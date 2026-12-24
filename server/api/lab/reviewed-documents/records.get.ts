import { defineEventHandler, getQuery, setHeader, createError } from 'h3';
import { prisma } from '~~/server/utils/prisma';
import { requirePermission } from '~~/server/services/access-control.service';
import { REVIEWED_DOCUMENTS_RESOURCE as RESOURCE, RRD_SERVICE_FIELD_ACTIONS } from '~~/shared/lab-reviewed-documents/catalog';
import { readReview } from '~~/server/services/lab/reviewed-documents/records';
import { registryQuery, registrySelect, registryRow } from '~~/server/services/lab/reviewed-documents/registry';
export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store');if(event.context.externalSessionRevoked)throw createError({statusCode:401});const actor=await requirePermission(event,RESOURCE,'VIEW');
  let fullView=false;
  try{await requirePermission(event,RESOURCE,'CREATE',{auditDenial:false});fullView=true;}
  catch(e:unknown){if((e as {statusCode?:number})?.statusCode!==403)throw e;}
  let adminView=false;
  if(fullView){try{await requirePermission(event,RESOURCE,'UPDATE',{auditDenial:false});await requirePermission(event,RESOURCE,'DELETE',{auditDenial:false});for(const [resource,action] of RRD_SERVICE_FIELD_ACTIONS)await requirePermission(event,resource,action,{auditDenial:false});adminView=true;}catch(e:unknown){if((e as {statusCode?:number})?.statusCode!==403)throw e;}}
  const query=getQuery(event);
  const {where,orderBy,page,pageSize,filtered}=registryQuery(query,fullView);
  if(query.preview==='1')return readReview(event,prisma,async()=>({total:await prisma.labReviewedDocument.count({where})}),'Подбор записей РРД','rrd.record.filter');
  return readReview(event,prisma,async()=>{
    const rows=await prisma.labReviewedDocument.findMany({where,skip:(page-1)*pageSize,take:pageSize,orderBy,select:registrySelect(fullView,adminView)});
    const total=await prisma.labReviewedDocument.count({where});
    return {rows:rows.map(registryRow),total,page,pageSize,fullView,adminView,actorId:actor.userId};
  },filtered?'Поиск и фильтрация записей РРД':'Просмотр записей РРД',filtered?'rrd.record.filter':'rrd.record.list');
});
