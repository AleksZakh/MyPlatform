import {defineEventHandler,getHeader,setHeader,createError} from 'h3';
import {prisma} from '~~/server/utils/prisma';
import {requirePermission} from '~~/server/services/access-control.service';
import {REVIEWED_DOCUMENTS_RESOURCE as RESOURCE} from '~~/shared/lab-reviewed-documents/catalog';
import {readReview} from '~~/server/services/lab/reviewed-documents/records';
export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store');if(event.context.externalSessionRevoked)throw createError({statusCode:401});
  if(getHeader(event,'x-space-rrd')!=='1')throw createError({statusCode:403});
  await requirePermission(event,RESOURCE,'VIEW');
  // The server audits the explicit save action only; preferences themselves stay in the browser.
  return readReview(event,prisma,async()=>({ok:true}),'Сохранение настроек столбцов РРД','rrd.record.layout');
});
