import {defineEventHandler,getRouterParam} from 'h3';
import {prisma} from '~~/server/utils/prisma';
import {attachmentAccess,listAttachments} from '~~/server/services/lab/reviewed-documents/attachments';
import {recordId} from '~~/server/services/lab/reviewed-documents/registry';
import {readReview} from '~~/server/services/lab/reviewed-documents/records';
export default defineEventHandler(async event=>{await attachmentAccess(event);const id=recordId(getRouterParam(event,'id'));return readReview(event,prisma,()=>listAttachments(prisma,id),'Просмотр вложений РРД','rrd.attachment.list',id);});
