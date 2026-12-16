import { defineEventHandler, getQuery, setHeader, createError } from 'h3';
import { prisma } from '~~/server/utils/prisma';
import { requirePermission } from '~~/server/services/access-control.service';
import { REVIEWED_DOCUMENTS_RESOURCE as RESOURCE } from '~~/shared/lab-reviewed-documents/catalog';
import { reviewLookups, type ReviewLookup } from '~~/shared/lab-reviewed-documents/create';
import { readReview, reviewOptions } from '~~/server/services/lab/reviewed-documents/records';
import { historyChoices } from '~~/server/services/lab/reviewed-documents/history';
export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store');if(event.context.externalSessionRevoked)throw createError({statusCode:401});
  await requirePermission(event,RESOURCE,'VIEW');await requirePermission(event,RESOURCE,'CREATE');
  const q=getQuery(event);const kind=q.kind as ReviewLookup;if(!reviewLookups.includes(kind))throw createError({statusCode:400});
  const search=q.search??'';if(typeof search!=='string'||search.length>500||search.includes('\0'))throw createError({statusCode:400});
  const id=(v:unknown)=>{if(v===undefined)return undefined;if(typeof v!=='string'||!/^\d+$/.test(v)||Number(v)<1||Number(v)>2147483647)throw createError({statusCode:400});return Number(v);};
  const page=id(q.page)??1;if(page>100000)throw createError({statusCode:400});
  if(q.all!==undefined&&q.all!=='1'&&q.all!=='0')throw createError({statusCode:400});
  const filters={contractorId:id(q.contractorId),manufacturerId:id(q.manufacturerId),objectId:id(q.objectId),contractId:id(q.contractId),typeId:id(q.typeId),supplierId:id(q.supplierId),materialId:id(q.materialId),all:q.all==='1'};
  return readReview(event,prisma,async()=>{
    const choices=await historyChoices(prisma,kind,search.trim(),page,filters);
    if(choices)return choices;
    return reviewOptions(prisma,kind,search.trim(),page,filters);
  },`Подбор справочных данных карточки РРД: ${kind}`,'rrd.record.lookup');
});
