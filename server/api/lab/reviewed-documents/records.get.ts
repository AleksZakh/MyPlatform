import { defineEventHandler, getQuery, setHeader, createError } from 'h3';
import { prisma } from '~~/server/utils/prisma';
import { requirePermission } from '~~/server/services/access-control.service';
import { REVIEWED_DOCUMENTS_RESOURCE as RESOURCE } from '~~/shared/lab-reviewed-documents/catalog';
import { readReview } from '~~/server/services/lab/reviewed-documents/records';
export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store');if(event.context.externalSessionRevoked)throw createError({statusCode:401});await requirePermission(event,RESOURCE,'VIEW');
  const q=getQuery(event),page=q.page===undefined?1:Number(q.page),pageSize=q.pageSize===undefined?25:Number(q.pageSize);
  if(!Number.isInteger(page)||page<1||page>100000||![10,25,50].includes(pageSize))throw createError({statusCode:400});
  // The create permission is currently the explicit OЛК editor role. No material data for view-only accounts.
  let fullView=false;
  try{await requirePermission(event,RESOURCE,'CREATE',{auditDenial:false});fullView=true;}
  catch(e:unknown){if((e as {statusCode?:number})?.statusCode!==403)throw e;}
  // Full editing and audit metadata are not part of this list. No hidden fields for partial viewers.
  return readReview(event,prisma,async()=>{
    const where={archivedAt:null};
    const rows=await prisma.labReviewedDocument.findMany({where,skip:(page-1)*pageSize,take:pageSize,orderBy:{id:'desc'},select:{id:true,sequenceNumber:true,incomingDate:true,incomingNumber:true,status:true,guaranteeLetterNumber:true,object:{select:{name:true}},contractObject:{select:{contract:{select:{number:true}}}},documentType:{select:{code:true}},contractor:{select:{name:true}},supplier:{select:{name:true}},constructionLayer:{select:{name:true}},constructionLayerText:true,mixtureDescription:true,compositionNumber:true,note:true,materials:fullView?{orderBy:{position:'asc'},select:{position:true,material:{select:{name:true}},manufacturer:{select:{name:true}}}}:false,reviewers:{select:{user:{select:{fullName:true,login:true}}}}}});
    const total=await prisma.labReviewedDocument.count({where});
    return {rows:rows.map(r=>({...r,incomingDate:r.incomingDate.toISOString().slice(0,10)})),total,page,pageSize,fullView};
  },'Просмотр записей РРД','rrd.record.list');
});
