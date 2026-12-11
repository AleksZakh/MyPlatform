import { defineEventHandler,getQuery,setHeader,createError } from 'h3';
import { prisma } from '~~/server/utils/prisma';
import { requirePermission } from '~~/server/services/access-control.service';
import { REVIEWED_DOCUMENTS_RESOURCE, REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE as RESOURCE } from '~~/shared/lab-reviewed-documents/catalog';
import { isRelationKind, relationLabels } from '~~/shared/lab-reviewed-documents/relations';
import { idOf, recordDictionary } from '~~/server/services/lab/reviewed-documents/dictionaries';
import { relationOptions, linkedOptions } from '~~/server/services/lab/reviewed-documents/relations';
export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store');
  if(event.context.externalSessionRevoked)throw createError({statusCode:401});
  await requirePermission(event,REVIEWED_DOCUMENTS_RESOURCE,'VIEW');
  await requirePermission(event,RESOURCE,'VIEW');
  const q=getQuery(event),kind=q.kind,side=q.side;
  if(!isRelationKind(kind)||!(side==='left'||side==='right'||side==='linked'))throw createError({statusCode:400});
  const search=q.search===undefined?'':q.search;
  if(typeof search!=='string'||search.length>500||search.includes('\0'))throw createError({statusCode:400});
  const page=q.page===undefined?1:idOf(Number(q.page));
  const take=q.pageSize===undefined?25:Number(q.pageSize);
  if(page>100000||![10,25,50].includes(take))throw createError({statusCode:400});
  const leftId=side==='linked'?idOf(Number(q.leftId)):null;
  return prisma.$transaction(async db=>{
    const paging={skip:(page-1)*take,take};
    const result=side==='linked'?await linkedOptions(db,kind,leftId!,paging):await relationOptions(db,kind,side,search.trim(),paging);
    await recordDictionary(event,db,'VIEW',`Связи справочников: ${relationLabels[kind].title}; ${side==='linked'?'связанные позиции':'поиск позиций'}`,undefined,undefined,undefined,undefined,'rrd.dictionary.query');
    return {...result,page,pageSize:take};
  });
});
