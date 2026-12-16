import {createError,type H3Event} from 'h3';
import type {Prisma} from '@prisma/client';
import {recordReview} from './records';

const fail=(message:string,statusCode=409):never=>{throw createError({message,statusCode,data:{message}})};
const source='recipes-2025';
const range=(v:unknown):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>0&&v<=2147483647;

export function linkInput(input:unknown){
  if(!input||typeof input!=='object'||Array.isArray(input))return fail('Нужно выбрать сотрудника.',400);
  const {id,userId,count,...extra}=input as Record<string,unknown>;
  if(Object.keys(extra).length||!range(id)||!range(userId)||!range(count))return fail('Проверьте выбранного сотрудника и количество документов.',400);
  return {id,userId,count};
}
export async function historyOptions(db:Prisma.TransactionClient,query:unknown){
  if(typeof query!=='string'||query.length>120||query.includes('\0'))return fail('Некорректный запрос.',400);
  const match={contains:query.trim(),mode:'insensitive' as const};
  const rows=await db.rrdHistoricalReviewer.findMany({
    where:{source,linkedUserId:null,documents:{some:{}}},
    select:{id:true,name:true,_count:{select:{documents:true}}},orderBy:{name:'asc'}
  });
  const candidates=match.contains.length<2?[]:await db.user.findMany({
    where:{authType:'DOMAIN',deletedAt:null,OR:[{fullName:match},{login:match}]},
    select:{id:true,fullName:true,login:true},orderBy:[{fullName:'asc'},{id:'asc'}],take:26
  });
  return {rows:rows.map(r=>({id:r.id,name:r.name,count:r._count.documents})),candidates:candidates.slice(0,25),more:candidates.length>25};
}
// Called from a serializable reviewWrite transaction. No changes to accounts, permissions or authors of record creation.
export async function linkHistorical(event:H3Event,db:Prisma.TransactionClient,actorId:number,input:ReturnType<typeof linkInput>){
  const {id,userId,count}=input;
  const person=await db.rrdHistoricalReviewer.findFirst({where:{id,source,linkedUserId:null},select:{name:true}});
  if(!person)return fail('Эта привязка уже изменилась. Обновите список.');
  const user=await db.user.findFirst({where:{id:userId,authType:'DOMAIN',deletedAt:null},select:{id:true}});
  if(!user)return fail('Учётная запись больше недоступна.');
  const claimed=await db.rrdHistoricalReviewer.updateMany({where:{id,linkedUserId:null},data:{linkedUserId:userId}});
  if(claimed.count!==1)return fail('Сотрудник уже выбран. Обновите список.');
  // Include archived rows, while keeping their archive flags and original creator untouched.
  const inserted=await db.$executeRaw`
    INSERT INTO lab_reviewed_document_reviewers ("documentId","userId")
    SELECT d.id,${userId}::int FROM lab_reviewed_documents d
    WHERE d."pendingReviewerId"=${id}::int AND d."sourceKey" LIKE 'recipes-2025:%'
      AND NOT EXISTS (SELECT 1 FROM lab_reviewed_document_reviewers r WHERE r."documentId"=d.id)`;
  if(inserted!==count)return fail('Изменился список документов. Обновите данные и подтвердите количество заново.');
  const updated=await db.labReviewedDocument.updateMany({where:{pendingReviewerId:id},data:{
    pendingReviewerId:null,updatedById:actorId,version:{increment:1}
  }});
  if(updated.count!==count)return fail('Проверьте количество документов. Привязка отменена.');
  await recordReview(event,db,'UPDATE',`РРД 2025. Проверяющий № ${id} связан с сотрудником № ${userId}. Документов — ${count}`,
    'rrd.history.link',undefined,{source,historyId:id,userId,count});
  return {id,userId,count};
}
