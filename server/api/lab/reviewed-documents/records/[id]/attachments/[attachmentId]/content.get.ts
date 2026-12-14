import {defineEventHandler,getRouterParam,getQuery,setHeader,createError} from 'h3';
import {prisma} from '~~/server/utils/prisma';
import {attachmentAccess,findAttachment} from '~~/server/services/lab/reviewed-documents/attachments';
import {loadReviewPdf,reviewPdfDisposition} from '~~/server/services/lab/reviewed-documents/file-storage';
import {recordId} from '~~/server/services/lab/reviewed-documents/registry';
import {readReview} from '~~/server/services/lab/reviewed-documents/records';
export default defineEventHandler(async event=>{await attachmentAccess(event);const id=recordId(getRouterParam(event,'id')),aid=recordId(getRouterParam(event,'attachmentId')),preview=getQuery(event).preview==='1';const result=await readReview(event,prisma,async()=>{const a=await findAttachment(prisma,id,aid);if(a.kind!=='PDF'||!a.originalName)throw createError({statusCode:404});return {name:a.originalName,data:await loadReviewPdf(a)};},`PDF РРД № ${aid}: ${preview?'предпросмотр':'скачивание'}`,preview?'rrd.attachment.preview':'rrd.attachment.download',id);setHeader(event,'Content-Type','application/pdf');setHeader(event,'Content-Disposition',reviewPdfDisposition(result.name));setHeader(event,'X-Content-Type-Options','nosniff');setHeader(event,'Content-Length',String(result.data.length));return result.data;});
