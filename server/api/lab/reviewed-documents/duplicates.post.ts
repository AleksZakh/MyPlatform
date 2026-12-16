import {defineEventHandler,getHeader,readBody,setHeader,createError} from 'h3';
import {prisma} from '~~/server/utils/prisma';
import {requirePermission} from '~~/server/services/access-control.service';
import {REVIEWED_DOCUMENTS_RESOURCE as RESOURCE} from '~~/shared/lab-reviewed-documents/catalog';
import {parseReviewCreate,reviewValidationData} from '~~/shared/lab-reviewed-documents/create';
import {readReview} from '~~/server/services/lab/reviewed-documents/records';
import {duplicateCandidates} from '~~/server/services/lab/reviewed-documents/duplicates';
export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store');if(event.context.externalSessionRevoked)throw createError({statusCode:401});
  if(getHeader(event,'x-space-rrd')!=='1')throw createError({statusCode:403});
  await requirePermission(event,RESOURCE,'VIEW');const actor=await requirePermission(event,RESOURCE,'CREATE');
  if(event.context.usageActor?.id!==actor.userId)throw createError({statusCode:401});
  let input;try{input=parseReviewCreate(await readBody(event),undefined,actor.userId);}catch(e){const data=reviewValidationData(e);throw createError({statusCode:400,message:data.message,data});}
  return readReview(event,prisma,()=>duplicateCandidates(prisma,input),'Проверка возможных дублей РРД','rrd.record.duplicates');
});
