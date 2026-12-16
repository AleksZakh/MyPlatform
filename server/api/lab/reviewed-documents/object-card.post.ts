import {defineEventHandler,getHeader,readBody,setHeader,createError} from 'h3';
import {prisma} from '~~/server/utils/prisma';
import {requirePermission} from '~~/server/services/access-control.service';
import {REVIEWED_DOCUMENTS_RESOURCE as RESOURCE,REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE as DICT} from '~~/shared/lab-reviewed-documents/catalog';
import {idOf,invalid,recordDictionary} from '~~/server/services/lab/reviewed-documents/dictionaries';
import {partyRoles} from '~~/server/services/lab/reviewed-documents/object-card';
import {reviewWrite} from '~~/server/services/lab/reviewed-documents/edit';
export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store');
  if(event.context.externalSessionRevoked)throw createError({statusCode:401});
  if(getHeader(event,'x-space-rrd')!=='1')throw createError({statusCode:403});
  await requirePermission(event,RESOURCE,'VIEW');await requirePermission(event,RESOURCE,'CREATE');
  await requirePermission(event,DICT,'VIEW');await requirePermission(event,DICT,'UPDATE');
  const body=await readBody(event);
  if(!body||!partyRoles.includes(body.role)||!['pin','hide','reset'].includes(body.mode))return invalid('Проверьте параметры карточки.');
  const objectId=idOf(body.objectId),organizationId=idOf(body.organizationId),role:string=body.role;
  const key={objectId,role,organizationId},where={objectId_role_organizationId:key};
  return reviewWrite(prisma,async tx=>{
    const before=await tx.rrdObjectPreference.findUnique({where});
    if(!await tx.testObject.findFirst({where:{id:objectId,deletedAt:null},select:{id:true}}))return invalid('Объект недоступен.',409);
    if(body.mode==='reset'){
      if(before)await tx.rrdObjectPreference.delete({where});
    }else{
      const flags=role==='suppliers'?{isSupplier:true}:role==='contractors'?{isContractor:true}:{isManufacturer:true};
      if(!await tx.labReviewCounterparty.findFirst({where:{id:organizationId,isActive:true,...flags},select:{id:true}}))return invalid('Организация недоступна для данной роли.',409);
      const hidden=body.mode==='hide';
      await tx.rrdObjectPreference.upsert({where,create:{...key,hidden},update:{hidden}});
    }
    await recordDictionary(event,tx,'UPDATE','Настройка подсказок объекта РРД','TestObject',objectId,
      {mode:before?(before.hidden?'hide':'pin'):'reset',...key},{mode:body.mode,...key},'rrd.object.preference');
    return {success:true};
  });
});
