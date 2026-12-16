import { defineEventHandler,getQuery,setHeader,createError } from 'h3';
import { prisma } from '~~/server/utils/prisma';
import { requirePermission } from '~~/server/services/access-control.service';
import { REVIEWED_DOCUMENTS_RESOURCE, REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE as RESOURCE } from '~~/shared/lab-reviewed-documents/catalog';
import { readAuditedDictionary, idOf } from '~~/server/services/lab/reviewed-documents/dictionaries';
export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store');
  if(event.context.externalSessionRevoked)throw createError({statusCode:401});
  await requirePermission(event,REVIEWED_DOCUMENTS_RESOURCE,'VIEW');
  await requirePermission(event,RESOURCE,'VIEW');
  const q=getQuery(event), kind=q.kind;
  const search=typeof q.search==='string'?q.search.trim():'';
  if(search.length>500||search.includes('\u0000'))throw createError({statusCode:400});
  const page=q.page===undefined?1:idOf(Number(q.page));
  const pageSize=q.pageSize===undefined?25:Number(q.pageSize);
  if(![10,25,50].includes(pageSize)||page>100000)throw createError({statusCode:400});
  const skip=(page-1)*pageSize, take=pageSize;
  const contains={contains:search,mode:'insensitive' as const};
  const target = search || page>1 || kind==='objects' || kind==='manufacturers' || kind==='contractObjects' ? 'rrd.dictionary.query' : RESOURCE;
  return readAuditedDictionary(event,prisma,async db=>{
    let rows:unknown[],total:number;
    if(kind==='contracts') {
      const where={OR:[{number:contains},{title:contains}]};
      rows=await db.labReviewContract.findMany({where,skip,take,orderBy:[{number:'asc'},{id:'asc'}]}); total=await db.labReviewContract.count({where});
    } else if(kind==='counterparties') {
      const where={OR:[{name:contains},{aliases:{some:{alias:contains}}}]};
      rows=await db.labReviewCounterparty.findMany({where,skip,take,orderBy:[{name:'asc'},{id:'asc'}]}); total=await db.labReviewCounterparty.count({where});
    } else if(kind==='layers') {
      const where={name:contains};
      rows=await db.labReviewConstructionLayer.findMany({where,skip,take,orderBy:[{name:'asc'},{id:'asc'}]}); total=await db.labReviewConstructionLayer.count({where});
    } else if(kind==='types') {
      const where={OR:[{name:contains},{code:contains}]};
      rows=await db.labReviewDocumentType.findMany({where,skip,take,orderBy:[{code:'asc'},{id:'asc'}]}); total=await db.labReviewDocumentType.count({where});
    } else if(kind==='objects'||kind==='manufacturers') {
      const where={name:contains,deletedAt:null};
      if(kind==='objects') {rows=await db.testObject.findMany({where,skip,take,orderBy:[{name:'asc'},{id:'asc'}],select:{id:true,name:true}}); total=await db.testObject.count({where});}
      else {rows=await db.manufacturer.findMany({where,skip,take,orderBy:[{name:'asc'},{id:'asc'}],select:{id:true,name:true}}); total=await db.manufacturer.count({where});}
    } else if(kind==='contractObjects') {
      const contractId=idOf(Number(q.contractId));
      const where={contractId};
      rows=await db.labReviewContractObject.findMany({where,skip,take,orderBy:{objectId:'asc'},select:{objectId:true,object:{select:{id:true,name:true,deletedAt:true}}}}); total=await db.labReviewContractObject.count({where});
    } else throw createError({statusCode:400,message:'Неизвестный справочник.'});
    return {rows,total,page,pageSize};
  },`Просмотр справочника РРД: ${kind}`,target);
});
