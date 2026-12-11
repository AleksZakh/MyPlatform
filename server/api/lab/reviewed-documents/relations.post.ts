import { defineEventHandler,readBody,getHeader,setHeader,createError } from 'h3';
import { prisma } from '~~/server/utils/prisma';
import { requirePermission } from '~~/server/services/access-control.service';
import { REVIEWED_DOCUMENTS_RESOURCE, REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE as RESOURCE } from '~~/shared/lab-reviewed-documents/catalog';
import { isRelationKind, relationLabels } from '~~/shared/lab-reviewed-documents/relations';
import { idOf, recordDictionary } from '~~/server/services/lab/reviewed-documents/dictionaries';
import { changeRelation } from '~~/server/services/lab/reviewed-documents/relations';
export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store');
  if(event.context.externalSessionRevoked)throw createError({statusCode:401});
  if(getHeader(event,'x-space-rrd')!=='1')throw createError({statusCode:403});
  await requirePermission(event,REVIEWED_DOCUMENTS_RESOURCE,'VIEW');
  await requirePermission(event,RESOURCE,'VIEW');
  await requirePermission(event,RESOURCE,'UPDATE');
  const body=await readBody(event);
  if(!body||typeof body!=='object'||Array.isArray(body))throw createError({statusCode:400});
  const {kind,link}=body;
  if(!isRelationKind(kind)||typeof link!=='boolean')throw createError({statusCode:400});
  const leftId=idOf(body.leftId),rightId=idOf(body.rightId);
  try {
    return await prisma.$transaction(async db=>{
      const {entity,data,before}=await changeRelation(db,kind,leftId,rightId,link);
      await recordDictionary(event,db,'UPDATE',`${relationLabels[kind].title}: ${before===link?'без изменений':link?'добавлена связь':'удалена связь'} (${leftId}, ${rightId})`,entity,leftId,{...data,linked:before},{...data,linked:link},'rrd.dictionary.link');
      return {success:true,changed:before!==link};
    },{isolationLevel:'Serializable'});
  }catch(error:unknown){
    if(['P2002','P2003','P2025','P2034'].includes((error as {code?:string})?.code||''))throw createError({statusCode:409,message:'Связь изменена другим пользователем или позиция недоступна. Обновите список.'});
    throw error;
  }
});
