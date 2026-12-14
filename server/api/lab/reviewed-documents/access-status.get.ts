import {defineEventHandler,setHeader,createError} from 'h3';
import {prisma} from '~~/server/utils/prisma';
import {requirePermission} from '~~/server/services/access-control.service';
import {REVIEWED_DOCUMENTS_RESOURCE as R} from '~~/shared/lab-reviewed-documents/catalog';
import {moscowDay,dayText} from '~~/shared/lab-reviewed-documents/temporary-access';
import {hasPermanentAdmin} from '~~/server/services/lab/reviewed-documents/temporary-access';
export default defineEventHandler(async event=>{setHeader(event,'Cache-Control','private, no-store');if(event.context.externalSessionRevoked)throw createError({statusCode:401});const actor=await requirePermission(event,R,'VIEW');const canManage=await hasPermanentAdmin(event);let temporaryUntil=null;if(!canManage){const day=moscowDay();try{const p=await requirePermission(event,R,'UPDATE',{auditDenial:false});if(p.sources.includes('TEMPORARY_RRD')){const row=await prisma.labReviewTemporaryAccess.findFirst({where:{id:event.context.rrdTemporaryGrantId,userId:actor.userId,revokedAt:null,startsOn:{lte:day},endsOn:{gte:day}},select:{endsOn:true}});if(row)temporaryUntil=dayText(row.endsOn);}}catch(e){if((e as {statusCode?:number}).statusCode!==403)throw e;}}return {canManage,temporaryUntil};});
