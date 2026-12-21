import {createError,type H3Event} from 'h3';
import type {Prisma,PrismaClient} from '@prisma/client';
import type {ReviewCreateInput,ReviewOption} from '~~/shared/lab-reviewed-documents/create';
import type {ReviewEditSnapshot} from '~~/shared/lab-reviewed-documents/edit';
import {recordReview,validateReview} from './records';
const conflict=(message:string):never=>{throw createError({statusCode:409,message,data:{message}})};
const option={id:true,name:true} as const;
export async function editSnapshot(db:Prisma.TransactionClient,id:number):Promise<ReviewEditSnapshot>{
  const row=await db.labReviewedDocument.findFirst({where:{id,archivedAt:null},select:{pendingReviewer:{select:{name:true}},id:true,version:true,sequenceNumber:true,objectId:true,contractId:true,guaranteeLetterNumber:true,incomingDate:true,incomingNumber:true,supplierId:true,contractorId:true,constructionLayerId:true,constructionLayerText:true,mixtureDescription:true,documentTypeId:true,compositionNumber:true,status:true,note:true,object:{select:option},additionalObjects:{select:{object:{select:option}}},contractObject:{select:{contract:{select:{id:true,number:true,title:true}}}},supplier:{select:option},contractor:{select:option},constructionLayer:{select:option},documentType:{select:{...option,code:true}},reviewers:{orderBy:{userId:'asc'},select:{userId:true,user:{select:{id:true,fullName:true,login:true}}}},materials:{orderBy:{position:'asc'},select:{materialId:true,manufacturerId:true,material:{select:option},manufacturer:{select:option}}}}});
  if(!row)throw createError({statusCode:404,message:'Запись не найдена или архивирована.'});
  const additionalObject=row.additionalObjects?.[0]?.object??null;
  const c=row.contractObject?.contract;
  const input:ReviewCreateInput={objectId:row.objectId,additionalObjectId:additionalObject?.id??null,contractId:row.contractId,guaranteeLetterNumber:row.guaranteeLetterNumber,incomingDate:row.incomingDate.toISOString().slice(0,10).split('-').reverse().join('.'),incomingNumber:row.incomingNumber,supplierId:row.supplierId,contractorId:row.contractorId,constructionLayerId:row.constructionLayerId,constructionLayerText:row.constructionLayerText,mixtureDescription:row.mixtureDescription,documentTypeId:row.documentTypeId,compositionNumber:row.compositionNumber,status:row.status,note:row.note,reviewerIds:row.reviewers.map(r=>r.userId),materials:row.materials.map(m=>({materialId:m.materialId,manufacturerId:m.manufacturerId}))};
  return {historicalName:row.pendingReviewer?.name??null,id:row.id,version:row.version,sequenceNumber:row.sequenceNumber,input,additionalObject,object:row.object,contract:c?{id:c.id,name:c.title?`${c.number} — ${c.title}`:c.number}:null,supplier:row.supplier,contractor:row.contractor,layer:row.constructionLayer,type:{...row.documentType,name:`${row.documentType.code} — ${row.documentType.name}`},reviewers:row.reviewers.map(r=>({id:r.userId,name:r.user.fullName||r.user.login||String(r.userId)})),lines:row.materials.map(m=>({material:m.material,manufacturer:m.manufacturer}))};
}
export function mergeReviewers(current:ReviewOption[],saved:ReviewOption[]):ReviewOption[]{return [...current,...saved.filter(s=>!current.some(c=>c.id===s.id)).map(s=>({...s,name:`${s.name} (ранее выбран)`}))];}
export async function updateReview(event:H3Event,db:Prisma.TransactionClient,id:number,version:number,input:ReviewCreateInput,actorId:number,eligible:readonly number[]){
  const old=await editSnapshot(db,id);if(old.version!==version)return conflict('Запись уже изменена. Закройте карточку и откройте её заново.');
  if(old.historicalName ? input.reviewerIds.length!==0 : !input.reviewerIds.length)
    return conflict('Проверьте автора. Для исторических записей привязку выполняет администратор РРД.');
  if(input.documentTypeId!==old.input.documentTypeId)return conflict('Код документа и сквозной номер пока нельзя изменять.');
  if(input.additionalObjectId===undefined)input={...input,additionalObjectId:old.input.additionalObjectId};
  // Preserve the letter history on a letter -> contract transition.
  if(old.input.guaranteeLetterNumber&&input.contractId){const line=`состав был рассмотрен по гарантийному письму № ${old.input.guaranteeLetterNumber}`;const note=input.note||'';if(!note.split('\n').includes(line))input={...input,note:[note,line].filter(Boolean).join('\n')};if(input.note!.length>10000)return conflict('Примечание с историей письма превышает допустимую длину.');}
  const {fields,date,type,reviewerIds,materials,concrete}=await validateReview(db,input,actorId,eligible,old.input);
  const claimed=await db.labReviewedDocument.updateMany({where:{id,version,archivedAt:null},data:{...fields,incomingDate:new Date(`${date.iso}T00:00:00.000Z`),updatedById:actorId,version:{increment:1}}});
  if(claimed.count!==1)return conflict('Запись уже изменена. Откройте её заново.');
  if(concrete===null)await db.rrdConcreteSpec.deleteMany({where:{documentId:id}});
  else if(concrete)await db.rrdConcreteSpec.upsert({where:{documentId:id},create:{documentId:id,...concrete},update:concrete});
  if((input.additionalObjectId??null)!==(old.input.additionalObjectId??null)){
    await db.rrdAdditionalObject.deleteMany({where:{documentId:id}});
    if(input.additionalObjectId)await db.rrdAdditionalObject.create({data:{documentId:id,objectId:input.additionalObjectId}});
  }
  const beforeIds=[...old.input.reviewerIds].sort((a,b)=>a-b),afterIds=[...reviewerIds].sort((a,b)=>a-b);
  if(JSON.stringify(beforeIds)!==JSON.stringify(afterIds)){await db.labReviewedDocumentReviewer.deleteMany({where:{documentId:id}});await db.labReviewedDocumentReviewer.createMany({data:afterIds.map(userId=>({documentId:id,userId}))});}
  if(JSON.stringify(old.input.materials)!==JSON.stringify(materials)){await db.labReviewedDocumentMaterial.deleteMany({where:{documentId:id}});if(materials.length)await db.labReviewedDocumentMaterial.createMany({data:materials.map((m,i)=>({...m,documentId:id,position:i+1}))});}
  await recordReview(event,db,'UPDATE',`Изменён документ РРД: ${old.sequenceNumber} ${type.code}`,'rrd.record.update',id,{...fields,additionalObjectId:input.additionalObjectId??null,incomingDate:date.iso,reviewerIds:afterIds,materials,version:version+1},{...old.input,incomingDate:old.input.incomingDate.split('.').reverse().join('-'),reviewerIds:beforeIds,version});
  return {id,sequenceNumber:old.sequenceNumber,code:type.code,version:version+1};
}
export async function archiveReview(event:H3Event,db:Prisma.TransactionClient,id:number,version:number,actorId:number){
  if(!await db.user.findFirst({where:{id:actorId,status:'ACTIVE',deletedAt:null},select:{id:true}}))throw createError({statusCode:403});
  const row=await db.labReviewedDocument.findFirst({where:{id,archivedAt:null},select:{version:true,sequenceNumber:true,documentType:{select:{code:true}}}});
  if(!row||row.version!==version)return conflict('Запись уже изменена или архивирована. Обновите реестр.');
  const archivedAt=new Date();const result=await db.labReviewedDocument.updateMany({where:{id,version,archivedAt:null},data:{archivedAt,archivedById:actorId,updatedById:actorId,version:{increment:1}}});
  if(result.count!==1)return conflict('Запись уже изменена или архивирована. Обновите реестр.');
  await recordReview(event,db,'DELETE',`Архивирован документ РРД: ${row.sequenceNumber} ${row.documentType.code}`,'rrd.record.archive',id,{archivedAt,archivedById:actorId,version:version+1},{archivedAt:null,archivedById:null,version});
  return {id,ok:true};
}
export async function reviewWrite<T>(db:PrismaClient,fn:(tx:Prisma.TransactionClient)=>Promise<T>):Promise<T>{
  try{return await db.$transaction(fn,{isolationLevel:'Serializable',maxWait:5000,timeout:15000});}catch(e:unknown){const code=(e as {code?:string})?.code;if(['P2002','P2003','P2034'].includes(code||''))return conflict('Конфликт изменения данных. Обновите реестр и откройте карточку заново.');if(['P2028','P2024','P2037'].includes(code||'')){console.warn('[RRD DB]',{phase:'update/archive',code});throw createError({statusCode:503,message:'База данных временно занята. Проверьте реестр перед повтором.'});}throw e;}
}
