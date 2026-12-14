import {createError,getHeader,readMultipartFormData,setHeader,type H3Event} from 'h3';
import type {Prisma,PrismaClient} from '@prisma/client';
import {requirePermission} from '~~/server/services/access-control.service';
import {REVIEWED_DOCUMENTS_RESOURCE as RESOURCE} from '~~/shared/lab-reviewed-documents/catalog';
import {MAX_REVIEW_UPLOAD_BYTES,MAX_REVIEW_FILES,parseReviewLink,type ReviewLink} from '~~/shared/lab-reviewed-documents/attachments';
import {pdfMetadata,storeReviewPdf} from './file-storage';
import {recordReview} from './records';
const fail=(statusCode:number,message:string):never=>{throw createError({statusCode,message,data:{message}})};
export async function attachmentAccess(event:H3Event,write?:'CREATE'|'UPDATE'){
 setHeader(event,'Cache-Control','private, no-store');if(event.context.externalSessionRevoked)return fail(401,'Сессия завершена.');
 if(write&&getHeader(event,'x-space-rrd')!=='1')return fail(403,'Запрос отклонён.');
 await requirePermission(event,RESOURCE,'VIEW');const actor=await requirePermission(event,RESOURCE,'CREATE');
 if(write==='UPDATE')await requirePermission(event,RESOURCE,'UPDATE');
 if(event.context.usageActor?.id!==actor.userId)return fail(401,'Не определён пользователь.');return actor.userId;
}
export async function requireActiveReview(db:Prisma.TransactionClient,id:number){if(!await db.labReviewedDocument.findFirst({where:{id,archivedAt:null},select:{id:true}}))return fail(404,'Документ не найден или архивирован.');}
export async function touchReview(db:Prisma.TransactionClient,id:number,actorId:number){const r=await db.labReviewedDocument.updateMany({where:{id,archivedAt:null},data:{version:{increment:1},updatedById:actorId}});if(r.count!==1)return fail(409,'Документ изменён или архивирован.');}
type Upload={name:string;data:Buffer};
export function parseParts(parts:{name?:string;filename?:string;data:Buffer}[],withRecord:boolean){
 const files:Upload[]=[],links:ReviewLink[]=[];let record:unknown,hasRecord=false,hasLinks=false,total=0,pdfTotal=0;
 for(const part of parts){total+=part.data.length;if(total>MAX_REVIEW_UPLOAD_BYTES)return fail(413,'Слишком большой запрос.');
  if(part.name==='pdf'&&part.filename){if(files.length>=MAX_REVIEW_FILES)return fail(400,'Не более 10 PDF за запрос.');pdfTotal+=part.data.length;if(pdfTotal>20*1024*1024)return fail(413,'Суммарный объём PDF не более 20 МиБ.');pdfMetadata(part.filename,part.data);files.push({name:part.filename,data:part.data});}
  else if(part.name==='links'&&!part.filename&&!hasLinks){hasLinks=true;try{if(part.data.length>32000)throw Error('size');const parsed=JSON.parse(part.data.toString('utf8'));if(!Array.isArray(parsed)||parsed.length>MAX_REVIEW_FILES)throw Error('count');links.push(...parsed.map(parseReviewLink));}catch{return fail(400,'Некорректные ссылки (до 10 за запрос).');}}
  else if(part.name==='record'&&!part.filename&&withRecord&&!hasRecord){hasRecord=true;try{if(part.data.length>256000)throw Error('size');record=JSON.parse(part.data.toString('utf8'));}catch{return fail(400,'Некорректная карточка.');}}
  else return fail(400,'Неизвестное или повторное поле запроса.');
 }
 if(withRecord&&!hasRecord)return fail(400,'Не передана карточка.');if(!files.length&&!links.length)return fail(400,'Добавьте PDF или ссылку.');return {record,files,links};
}
export async function readAttachmentUpload(event:H3Event,withRecord=false){
 const len=getHeader(event,'content-length');if(!len||!/^\d+$/.test(len)||Number(len)>MAX_REVIEW_UPLOAD_BYTES||Number(len)<=0||getHeader(event,'transfer-encoding'))return fail(413,'Допустимый размер запроса — 22 МиБ, требуется Content-Length.');
 if(!getHeader(event,'content-type')?.toLowerCase().startsWith('multipart/form-data;'))return fail(400,'Ожидался multipart/form-data.');
 const parts=await readMultipartFormData(event);if(!parts)return fail(400,'Пустой запрос.');return parseParts(parts,withRecord);
}
export async function prepareAttachments(upload:ReturnType<typeof parseParts>){
 const files=[];for(const f of upload.files)files.push(await storeReviewPdf(f.name,f.data));return {files,links:upload.links};
}
export async function appendAttachments(event:H3Event,db:Prisma.TransactionClient,id:number,actorId:number,prepared:Awaited<ReturnType<typeof prepareAttachments>>,existing:boolean){
 if(existing)await touchReview(db,id,actorId);
 for(const f of prepared.files){const row=await db.labReviewedDocumentAttachment.create({data:{documentId:id,kind:'PDF',createdById:actorId,...f},select:{id:true}});await recordReview(event,db,'UPDATE','Добавлен PDF РРД','rrd.attachment.add',id,{attachmentId:row.id,name:f.originalName,sizeBytes:Number(f.sizeBytes),sha256:f.sha256});}
 for(const link of prepared.links){const row=await db.labReviewedDocumentAttachment.create({data:{documentId:id,kind:'LINK',createdById:actorId,...link},select:{id:true}});await recordReview(event,db,'UPDATE','Добавлена ссылка РРД','rrd.attachment.add',id,{attachmentId:row.id,kind:'LINK',url:link.url,label:link.label});}
}
export async function listAttachments(db:PrismaClient,id:number){await requireActiveReview(db,id);const rows=await db.labReviewedDocumentAttachment.findMany({where:{documentId:id,document:{archivedAt:null}},select:{id:true,kind:true,originalName:true,sizeBytes:true,url:true,label:true,createdAt:true},orderBy:{id:'asc'}});return rows.map(r=>({...r,sizeBytes:r.sizeBytes===null?null:Number(r.sizeBytes),createdAt:r.createdAt.toISOString()}));}
export async function findAttachment(db:Prisma.TransactionClient,id:number,attachmentId:number){const row=await db.labReviewedDocumentAttachment.findFirst({where:{id:attachmentId,documentId:id,document:{archivedAt:null}}});if(!row)return fail(404,'Вложение не найдено.');return row;}
