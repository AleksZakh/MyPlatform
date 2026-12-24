import {defineEventHandler,getQuery,setHeader,createError} from 'h3';
import {prisma} from '~~/server/utils/prisma';
import {requirePermission} from '~~/server/services/access-control.service';
import {REVIEWED_DOCUMENTS_RESOURCE as RESOURCE, RRD_SERVICE_FIELD_ACTIONS} from '~~/shared/lab-reviewed-documents/catalog';
import {readReview} from '~~/server/services/lab/reviewed-documents/records';
import {registryQuery} from '~~/server/services/lab/reviewed-documents/registry';
import {registryWorkbook,statisticsWorkbook} from '~~/server/services/lab/reviewed-documents/workbook';
import {reportPeriod,reviewReport} from '~~/server/services/lab/reviewed-documents/reporting';
export default defineEventHandler(async event=>{
 setHeader(event,'Cache-Control','private, no-store');if(event.context.externalSessionRevoked)throw createError({statusCode:401});
 await requirePermission(event,RESOURCE,'VIEW');await requirePermission(event,RESOURCE,'CREATE');
 const q=getQuery(event);let buffer:Buffer;let filename:string;
 if(q.kind==='statistics'){
  const period=reportPeriod(q);
  buffer=await readReview(event,prisma,async()=>statisticsWorkbook(await reviewReport(prisma,period)),`Экспорт статистики РРД: ${period.dateFrom} — ${period.dateTo}`,'rrd.report.export',undefined,'EXPORT');
  filename=`Space-RRD-statistics-${period.dateFrom}-${period.dateTo}.xlsx`;
 }else if(q.kind==='registry'){
  let adminView=false;try{await requirePermission(event,RESOURCE,'UPDATE',{auditDenial:false});await requirePermission(event,RESOURCE,'DELETE',{auditDenial:false});for(const [resource,action] of RRD_SERVICE_FIELD_ACTIONS)await requirePermission(event,resource,action,{auditDenial:false});adminView=true;}catch(e:unknown){if((e as {statusCode?:number})?.statusCode!==403)throw e;}
  const {where,orderBy}=registryQuery(q,true);
  if(q.columnMode!==undefined||q.columns!==undefined){
   const {exportColumns,writeRegistry}=await import('~~/server/services/lab/reviewed-documents/registry-export');
   const spec=exportColumns(q.columnMode,q.columns,adminView);
   buffer=await readReview(event,prisma,()=>writeRegistry(prisma,where,spec,adminView),
    'Экспорт РРД — '+(spec.visible?'как в таблице':'все поля реестра'),'rrd.record.export',undefined,'EXPORT');
  }else buffer=await readReview(event,prisma,()=>registryWorkbook(prisma,where,orderBy,adminView),'Экспорт отфильтрованного реестра РРД','rrd.record.export',undefined,'EXPORT');
  filename='Space-RRD-registry.xlsx';
 }else throw createError({statusCode:400,message:'Неизвестный вид отчёта.'});
 setHeader(event,'Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');setHeader(event,'Content-Disposition',`attachment; filename="${filename}"`);setHeader(event,'X-Content-Type-Options','nosniff');return buffer;
});
