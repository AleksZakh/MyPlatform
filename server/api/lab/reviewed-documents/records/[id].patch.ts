import {defineEventHandler,getHeader,getRouterParam,readBody,setHeader,createError} from 'h3';
import {prisma} from '~~/server/utils/prisma';
import {requirePermission} from '~~/server/services/access-control.service';
import {REVIEWED_DOCUMENTS_RESOURCE as RESOURCE} from '~~/shared/lab-reviewed-documents/catalog';
import {reviewValidationData} from '~~/shared/lab-reviewed-documents/create';
import {parseReviewEdit} from '~~/shared/lab-reviewed-documents/edit';
import {recordId} from '~~/server/services/lab/reviewed-documents/registry';
import {reviewerOptions} from '~~/server/services/lab/reviewed-documents/records';
import {updateReview,reviewWrite} from '~~/server/services/lab/reviewed-documents/edit';
export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store');if(event.context.externalSessionRevoked)throw createError({statusCode:401});if(getHeader(event,'x-space-rrd')!=='1')throw createError({statusCode:403});
  await requirePermission(event,RESOURCE,'VIEW');await requirePermission(event,RESOURCE,'CREATE');const actor=await requirePermission(event,RESOURCE,'UPDATE');if(event.context.usageActor?.id!==actor.userId)throw createError({statusCode:401});
  const id=recordId(getRouterParam(event,'id'));let body;try{body=parseReviewEdit(await readBody(event));}catch(e){const data=reviewValidationData(e);throw createError({statusCode:400,message:data.message,data});}
  if(body.input.materials.some(line=>line.manufacturerId!=null)&&getHeader(event,'x-space-rrd-org')!=='1')throw createError({statusCode:409,message:'Изменился справочник организаций. Обновите страницу и повторно выберите производителя.'});
  const eligible=body.input.reviewerIds.length?(await reviewerOptions(prisma)).map(r=>r.id):[];
  return reviewWrite(prisma,tx=>updateReview(event,tx,id,body.version,body.input,actor.userId,eligible));
});
