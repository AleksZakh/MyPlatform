import { defineEventHandler, setHeader, createError } from 'h3';
import { prisma } from '~~/server/utils/prisma';
import { requirePermission } from '~~/server/services/access-control.service';
import { REVIEWED_DOCUMENTS_RESOURCE as RESOURCE } from '~~/shared/lab-reviewed-documents/catalog';
import { readReview } from '~~/server/services/lab/reviewed-documents/records';
import { reviewCurrentYear } from '~~/shared/lab-reviewed-documents/create';
export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store');if(event.context.externalSessionRevoked)throw createError({statusCode:401});
  await requirePermission(event,RESOURCE,'VIEW');await requirePermission(event,RESOURCE,'CREATE');
  return readReview(event,prisma,async()=>({year:reviewCurrentYear()}),'Открытие карточки создания РРД','rrd.record.form');
});
