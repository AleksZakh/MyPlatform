import {defineEventHandler,getRouterParam,setHeader,createError} from 'h3';
import {prisma} from '~~/server/utils/prisma';
import {requirePermission} from '~~/server/services/access-control.service';
import {REVIEWED_DOCUMENTS_RESOURCE as RESOURCE} from '~~/shared/lab-reviewed-documents/catalog';
import {reviewCurrentYear} from '~~/shared/lab-reviewed-documents/create';
import {recordId} from '~~/server/services/lab/reviewed-documents/registry';
import {readReview,reviewerOptions} from '~~/server/services/lab/reviewed-documents/records';
import {editSnapshot,mergeReviewers} from '~~/server/services/lab/reviewed-documents/edit';
export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store');if(event.context.externalSessionRevoked)throw createError({statusCode:401});await requirePermission(event,RESOURCE,'VIEW');await requirePermission(event,RESOURCE,'CREATE');await requirePermission(event,RESOURCE,'UPDATE');
  const id=recordId(getRouterParam(event,'id'));
  return readReview(event,prisma,async()=>{const snapshot=await editSnapshot(prisma,id);return {snapshot,reviewers:snapshot.historicalName?[]:mergeReviewers(await reviewerOptions(prisma),snapshot.reviewers),year:reviewCurrentYear()};},`Открытие редактирования РРД № ${id}`,'rrd.record.edit',id);
});
