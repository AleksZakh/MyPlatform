import {defineEventHandler,getRouterParam,setHeader,createError} from 'h3';
import {prisma} from '~~/server/utils/prisma';
import {requirePermission} from '~~/server/services/access-control.service';
import {REVIEWED_DOCUMENTS_RESOURCE as RESOURCE} from '~~/shared/lab-reviewed-documents/catalog';
import {reviewCurrentYear} from '~~/shared/lab-reviewed-documents/create';
import {recordId} from '~~/server/services/lab/reviewed-documents/registry';
import {readReview,reviewerOptions} from '~~/server/services/lab/reviewed-documents/records';
import {editSnapshot} from '~~/server/services/lab/reviewed-documents/edit';
export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store');if(event.context.externalSessionRevoked)throw createError({statusCode:401});
  await requirePermission(event,RESOURCE,'VIEW');const actor=await requirePermission(event,RESOURCE,'CREATE');
  const id=recordId(getRouterParam(event,'id'));
  return readReview(event,prisma,async()=>({snapshot:await editSnapshot(prisma,id),reviewers:await reviewerOptions(prisma),actorId:actor.userId,year:reviewCurrentYear()}),`Открытие повторного рассмотрения РРД № ${id}`,'rrd.record.repeat.form',id);
});
