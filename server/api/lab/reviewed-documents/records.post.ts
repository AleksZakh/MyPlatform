import { defineEventHandler, getHeader, readBody, setHeader, createError } from 'h3';
import { prisma } from '~~/server/utils/prisma';
import { requirePermission } from '~~/server/services/access-control.service';
import { REVIEWED_DOCUMENTS_RESOURCE as RESOURCE } from '~~/shared/lab-reviewed-documents/catalog';
import {parseReviewSubmission,reviewValidationData} from '~~/shared/lab-reviewed-documents/create';
import { createReview, reviewerOptions } from '~~/server/services/lab/reviewed-documents/records';
export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store');if(event.context.externalSessionRevoked)throw createError({statusCode:401});
  if(getHeader(event,'x-space-rrd')!=='1')throw createError({statusCode:403});
  await requirePermission(event,RESOURCE,'VIEW');const permission=await requirePermission(event,RESOURCE,'CREATE');
  if(event.context.usageActor?.id!==permission.userId)throw createError({statusCode:401});
  const raw=await readBody(event);let submission;
  try{submission=parseReviewSubmission(raw);}catch(e){const data=reviewValidationData(e);throw createError({statusCode:400,message:data.message,data});}
  if(submission.input.materials.some(line=>line.manufacturerId!=null)&&getHeader(event,'x-space-rrd-org')!=='1')throw createError({statusCode:409,message:'Изменился справочник организаций. Обновите страницу и повторно выберите производителя.'});
  const eligible=(await reviewerOptions(prisma)).map(x=>x.id);
  try{return await prisma.$transaction(db=>createReview(event,db,submission.input,permission.userId,eligible,submission.previousDocumentId),{isolationLevel:'Serializable',maxWait:5000,timeout:15000});}
  catch(e:unknown){const code=(e as {code?:string})?.code;if(['P2002','P2003','P2034'].includes(code||''))throw createError({statusCode:409,message:'Данные изменились или заняты другой операцией. Проверьте реестр и повторите сохранение.'});if(['P2028','P2024','P2037'].includes(code||'')){console.warn('[RRD DB]',{phase:'create',code});throw createError({statusCode:503,message:'База данных временно занята. Проверьте реестр перед повторной попыткой.'});}throw e;}
});
