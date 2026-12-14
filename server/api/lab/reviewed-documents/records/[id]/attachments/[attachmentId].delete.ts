import {defineEventHandler,getRouterParam} from 'h3';
import {prisma} from '~~/server/utils/prisma';
import {attachmentAccess,findAttachment,touchReview} from '~~/server/services/lab/reviewed-documents/attachments';
import {recordId} from '~~/server/services/lab/reviewed-documents/registry';
import {recordReview} from '~~/server/services/lab/reviewed-documents/records';
import {reviewWrite} from '~~/server/services/lab/reviewed-documents/edit';
export default defineEventHandler(async event=>{const actor=await attachmentAccess(event,'UPDATE'),id=recordId(getRouterParam(event,'id')),attachmentId=recordId(getRouterParam(event,'attachmentId'));return reviewWrite(prisma,async db=>{await touchReview(db,id,actor);const a=await findAttachment(db,id,attachmentId);await db.labReviewedDocumentAttachment.delete({where:{id:attachmentId}});await recordReview(event,db,'DELETE','Удалено вложение РРД','rrd.attachment.remove',id,{attachmentId,removed:true},{attachmentId,removed:false,name:a.originalName,url:a.url,sha256:a.sha256});return {ok:true};});});
// Physical files are retained privately until an offline reconciliation/backup procedure.
