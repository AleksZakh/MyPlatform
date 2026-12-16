import {defineEventHandler,createError,getHeader} from 'h3';
import {prisma} from '~~/server/utils/prisma';
import {parseReviewSubmission,reviewValidationData} from '~~/shared/lab-reviewed-documents/create';
import {attachmentAccess,readAttachmentUpload,prepareAttachments,appendAttachments} from '~~/server/services/lab/reviewed-documents/attachments';
import {createReview,reviewerOptions} from '~~/server/services/lab/reviewed-documents/records';
import {reviewWrite} from '~~/server/services/lab/reviewed-documents/edit';
export default defineEventHandler(async event=>{
 const actor=await attachmentAccess(event,'CREATE');
 let upload:Awaited<ReturnType<typeof readAttachmentUpload>>;
 try{upload=await readAttachmentUpload(event,true);}catch(e){const status=(e as {statusCode?:number})?.statusCode;if(status!==400&&status!==413)throw e;const {message}=reviewValidationData(e);throw createError({statusCode:status,message,data:{message,fieldErrors:{attachments:message}}});}
 let submission;
 try{submission=parseReviewSubmission(upload.record);}catch(e){const data=reviewValidationData(e);throw createError({statusCode:400,message:data.message,data});}
  if(submission.input.materials.some(line=>line.manufacturerId!=null)&&getHeader(event,'x-space-rrd-org')!=='1')throw createError({statusCode:409,message:'Изменился справочник организаций. Обновите страницу и повторно выберите производителя.'});
 const eligible=(await reviewerOptions(prisma)).map(x=>x.id);const prepared=await prepareAttachments(upload);
 // Files are durable before metadata commits. Never unlink on ambiguous DB commit failure.
 return reviewWrite(prisma,async db=>{const row=await createReview(event,db,submission.input,actor,eligible,submission.previousDocumentId);await appendAttachments(event,db,row.id,actor,prepared,false);return row;});
});
