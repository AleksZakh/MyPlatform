import {defineEventHandler,getQuery,setHeader,createError} from 'h3';
import {prisma} from '~~/server/utils/prisma';
import {requirePermission} from '~~/server/services/access-control.service';
import {REVIEWED_DOCUMENTS_RESOURCE as RESOURCE} from '~~/shared/lab-reviewed-documents/catalog';
import {readReview} from '~~/server/services/lab/reviewed-documents/records';
import {reportPeriod,reviewReport} from '~~/server/services/lab/reviewed-documents/reporting';
export default defineEventHandler(async event=>{
 setHeader(event,'Cache-Control','private, no-store');if(event.context.externalSessionRevoked)throw createError({statusCode:401});
 await requirePermission(event,RESOURCE,'VIEW');await requirePermission(event,RESOURCE,'CREATE');
 const period=reportPeriod(getQuery(event));
 return readReview(event,prisma,()=>reviewReport(prisma,period),`Статистика РРД: ${period.dateFrom} — ${period.dateTo}`,'rrd.report.view');
});
