import { defineEventHandler,getQuery,setHeader,createError } from 'h3';
import { prisma } from '~~/server/utils/prisma';
import { requirePermission } from '~~/server/services/access-control.service';
import { REVIEWED_DOCUMENTS_RESOURCE, REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE as RESOURCE } from '~~/shared/lab-reviewed-documents/catalog';
import { isDictionaryKind } from '~~/shared/lab-reviewed-documents/dictionaries';
import { similarEntries,similarityPrefixes } from '~~/shared/lab-reviewed-documents/similarity';
import { idOf,recordDictionary } from '~~/server/services/lab/reviewed-documents/dictionaries';
export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store');
  if(event.context.externalSessionRevoked)throw createError({statusCode:401});
  await requirePermission(event,REVIEWED_DOCUMENTS_RESOURCE,'VIEW');
  await requirePermission(event,RESOURCE,'VIEW');
  const q=getQuery(event),kind=q.kind,value=q.value;
  if(!isDictionaryKind(kind)||typeof value!=='string'||value.length>1000||value.includes('\0'))throw createError({statusCode:400});
  const id=q.id===undefined?undefined:idOf(Number(q.id));
  const prefixes=similarityPrefixes(value);
  const notSelf=id?{id:{not:id}}:{};
  // Bound work to 500 matching candidates. Advisory check, not a uniqueness guarantee.
  const take=501, orderBy={id:'asc' as const};
  const match=prefixes.map(contains=>({contains,mode:'insensitive' as const}));
  return prisma.$transaction(async db=>{
    let rows:{id:number;label:string;isActive:boolean}[]=[];
    if(prefixes.length){
      if(kind==='contracts')rows=(await db.labReviewContract.findMany({where:{...notSelf,OR:match.map(number=>({number}))},take,orderBy,select:{id:true,number:true,isActive:true}})).map(x=>({id:x.id,label:x.number,isActive:x.isActive}));
      else if(kind==='counterparties')rows=(await db.labReviewCounterparty.findMany({where:{...notSelf,OR:match.map(name=>({name}))},take,orderBy,select:{id:true,name:true,isActive:true}})).map(x=>({id:x.id,label:x.name,isActive:x.isActive}));
      else if(kind==='layers')rows=(await db.labReviewConstructionLayer.findMany({where:{...notSelf,OR:match.map(name=>({name}))},take,orderBy,select:{id:true,name:true,isActive:true}})).map(x=>({id:x.id,label:x.name,isActive:x.isActive}));
      else rows=(await db.labReviewDocumentType.findMany({where:{...notSelf,OR:match.map(name=>({name}))},take,orderBy,select:{id:true,name:true,isActive:true}})).map(x=>({id:x.id,label:x.name,isActive:x.isActive}));
    }
    await recordDictionary(event,db,'VIEW',`Поиск похожих позиций: ${kind}`,undefined,undefined,undefined,undefined,'rrd.dictionary.query');
    return {rows:similarEntries(value,rows.slice(0,500)),limited:rows.length>500};
  });
});
