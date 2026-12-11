import { defineEventHandler,readBody,getHeader,setHeader,createError } from 'h3';
import { prisma } from '~~/server/utils/prisma';
import { requirePermission } from '~~/server/services/access-control.service';
import { REVIEWED_DOCUMENTS_RESOURCE, REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE as RESOURCE } from '~~/shared/lab-reviewed-documents/catalog';
import { isDictionaryKind } from '~~/shared/lab-reviewed-documents/dictionaries';
import { recordDictionary, saveDictionary, idOf } from '~~/server/services/lab/reviewed-documents/dictionaries';
export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store');
  if(event.context.externalSessionRevoked)throw createError({statusCode:401});
  if(getHeader(event,'x-space-rrd')!=='1')throw createError({statusCode:403});
  await requirePermission(event,REVIEWED_DOCUMENTS_RESOURCE,'VIEW');
  await requirePermission(event,RESOURCE,'VIEW');
  const body=await readBody(event);
  if(!body||typeof body!=='object'||Array.isArray(body))throw createError({statusCode:400});
  const kind=body.kind;
  if(!isDictionaryKind(kind)&&kind!=='contractObjects')throw createError({statusCode:400});
  const action=kind==='contractObjects'||body.id!==undefined?'UPDATE':'CREATE';
  await requirePermission(event,RESOURCE,action);
  try {
    return await prisma.$transaction(async db=>{
      if(kind==='contractObjects') {
        const contractId=idOf(body.contractId),objectId=idOf(body.objectId);
        if(typeof body.link!=='boolean')throw createError({statusCode:400});
        const where={contractId_objectId:{contractId,objectId}};
        const before=await db.labReviewContractObject.findUnique({where});
        if(body.link) {
          if(!await db.labReviewContract.findFirst({where:{id:contractId,isActive:true}})||!await db.testObject.findFirst({where:{id:objectId,deletedAt:null}}))throw createError({statusCode:409,message:'Договор или объект недоступен.'});
          if(!before)await db.labReviewContractObject.create({data:{contractId,objectId}});
        } else if(before) {
          if(await db.labReviewedDocument.count({where:{contractId,objectId}}))throw createError({statusCode:409,message:'Связь используется в реестре.'});
          await db.labReviewContractObject.delete({where});
        }
        await recordDictionary(event,db,'UPDATE','Изменение связи договора и объекта','LabReviewContractObject',contractId,{contractId,objectId,linked:!!before},{contractId,objectId,linked:body.link},'rrd.dictionary.link');
        return {success:true};
      }
      const {before,after,entity}=await saveDictionary(db,kind,body);
      await recordDictionary(event,db,action,`Справочник РРД: ${kind}`,entity,after.id,before??undefined,after,action==='CREATE'?'rrd.dictionary.create':'rrd.dictionary.update');
      return {success:true,row:after};
    },{isolationLevel:'Serializable'});
  } catch(error:unknown) {
    const code=(error as {code?:string})?.code;
    if(code==='P2002'||code==='P2003'||code==='P2034')throw createError({statusCode:409,message:'Запись или связь уже существует, используется либо изменена другим пользователем. Обновите список.'});
    throw error;
  }
});
