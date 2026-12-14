import {defineEventHandler,createError} from 'h3';
import {prisma} from '~~/server/utils/prisma';
import {parseReviewSubmission} from '~~/shared/lab-reviewed-documents/create';
import {attachmentAccess,readAttachmentUpload,prepareAttachments,appendAttachments} from '~~/server/services/lab/reviewed-documents/attachments';
import {createReview,reviewerOptions} from '~~/server/services/lab/reviewed-documents/records';
import {reviewWrite} from '~~/server/services/lab/reviewed-documents/edit';
export default defineEventHandler(async event=>{
 const actor=await attachmentAccess(event,'CREATE'),upload=await readAttachmentUpload(event,true);let submission;
 try{submission=parseReviewSubmission(upload.record);}catch(e){throw createError({statusCode:400,message:e instanceof Error?e.message:'Некорректная карточка.'});}
 const eligible=(await reviewerOptions(prisma)).map(x=>x.id);const prepared=await prepareAttachments(upload);
 // Files are durable before metadata commits. Never unlink on ambiguous DB commit failure.
 return reviewWrite(prisma,async db=>{const row=await createReview(event,db,submission.input,actor,eligible,submission.previousDocumentId);await appendAttachments(event,db,row.id,actor,prepared,false);return row;});
});
