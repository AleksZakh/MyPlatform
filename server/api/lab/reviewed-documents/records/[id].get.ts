import { defineEventHandler, getRouterParam, setHeader, createError } from 'h3';
import { prisma } from '~~/server/utils/prisma';
import { requirePermission } from '~~/server/services/access-control.service';
import { REVIEWED_DOCUMENTS_RESOURCE as RESOURCE } from '~~/shared/lab-reviewed-documents/catalog';
import { readReview } from '~~/server/services/lab/reviewed-documents/records';
import { recordId, registrySelect, registryRow } from '~~/server/services/lab/reviewed-documents/registry';
export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store');if(event.context.externalSessionRevoked)throw createError({statusCode:401});await requirePermission(event,RESOURCE,'VIEW');
  let fullView=false;
  try{await requirePermission(event,RESOURCE,'CREATE',{auditDenial:false});fullView=true;}
  catch(e:unknown){if((e as {statusCode?:number})?.statusCode!==403)throw e;}
  const allowed=async(action:'UPDATE'|'DELETE')=>{if(!fullView)return false;try{await requirePermission(event,RESOURCE,action,{auditDenial:false});return true;}catch(e:unknown){if((e as {statusCode?:number})?.statusCode===403)return false;throw e;}};
  const canEdit=await allowed('UPDATE'),canArchive=await allowed('DELETE');
  const id=recordId(getRouterParam(event,'id'));
  return readReview(event,prisma,async()=>{
    const row=await prisma.labReviewedDocument.findFirst({where:{id,archivedAt:null},select:{...registrySelect(fullView,canEdit&&canArchive),previousDocumentId:true,...(canArchive||canEdit?{version:true}:{})}});
    if(!row)throw createError({statusCode:404,message:'Запись не найдена или архивирована.'});
    return {row:registryRow(row),fullView,canEdit,canArchive};
  },`Просмотр карточки РРД № ${id}`,'rrd.record.detail',id);
});
