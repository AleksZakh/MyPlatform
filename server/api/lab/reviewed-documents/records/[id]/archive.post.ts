import {defineEventHandler,getHeader,getRouterParam,readBody,setHeader,createError} from 'h3';
import {prisma} from '~~/server/utils/prisma';
import {requirePermission} from '~~/server/services/access-control.service';
import {REVIEWED_DOCUMENTS_RESOURCE as RESOURCE} from '~~/shared/lab-reviewed-documents/catalog';
import {parseReviewArchive} from '~~/shared/lab-reviewed-documents/edit';
import {recordId} from '~~/server/services/lab/reviewed-documents/registry';
import {archiveReview,reviewWrite} from '~~/server/services/lab/reviewed-documents/edit';
export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store');if(event.context.externalSessionRevoked)throw createError({statusCode:401});if(getHeader(event,'x-space-rrd')!=='1')throw createError({statusCode:403});
  await requirePermission(event,RESOURCE,'VIEW');await requirePermission(event,RESOURCE,'CREATE');const actor=await requirePermission(event,RESOURCE,'DELETE');if(event.context.usageActor?.id!==actor.userId)throw createError({statusCode:401});
  const id=recordId(getRouterParam(event,'id'));let body;try{body=parseReviewArchive(await readBody(event));}catch(e){throw createError({statusCode:400,message:e instanceof Error?e.message:'Некорректный запрос.'});}
  return reviewWrite(prisma,tx=>archiveReview(event,tx,id,body.version,actor.userId));
});
