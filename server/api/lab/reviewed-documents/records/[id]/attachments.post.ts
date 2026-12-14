import {defineEventHandler,getRouterParam} from 'h3';
import {prisma} from '~~/server/utils/prisma';
import {attachmentAccess,readAttachmentUpload,prepareAttachments,appendAttachments,requireActiveReview} from '~~/server/services/lab/reviewed-documents/attachments';
import {recordId} from '~~/server/services/lab/reviewed-documents/registry';
import {reviewWrite} from '~~/server/services/lab/reviewed-documents/edit';
export default defineEventHandler(async event=>{const actor=await attachmentAccess(event,'UPDATE'),id=recordId(getRouterParam(event,'id'));await requireActiveReview(prisma,id);const upload=await readAttachmentUpload(event),prepared=await prepareAttachments(upload);return reviewWrite(prisma,async db=>{await appendAttachments(event,db,id,actor,prepared,true);return {ok:true};});});
