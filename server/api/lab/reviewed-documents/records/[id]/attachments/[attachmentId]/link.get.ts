import {defineEventHandler,getRouterParam,sendRedirect,createError,setHeader} from 'h3';
import {prisma} from '~~/server/utils/prisma';
import {attachmentAccess,findAttachment} from '~~/server/services/lab/reviewed-documents/attachments';
import {parseReviewLink} from '~~/shared/lab-reviewed-documents/attachments';
import {recordId} from '~~/server/services/lab/reviewed-documents/registry';
import {readReview} from '~~/server/services/lab/reviewed-documents/records';
export default defineEventHandler(async event=>{await attachmentAccess(event);const id=recordId(getRouterParam(event,'id')),aid=recordId(getRouterParam(event,'attachmentId'));const url=await readReview(event,prisma,async()=>{const a=await findAttachment(prisma,id,aid);if(a.kind!=='LINK')throw createError({statusCode:404});return parseReviewLink({url:a.url,label:a.label}).url;},`Открыта ссылка РРД № ${aid}`,'rrd.attachment.link',id);setHeader(event,'Referrer-Policy','no-referrer');return sendRedirect(event,url,302);});
