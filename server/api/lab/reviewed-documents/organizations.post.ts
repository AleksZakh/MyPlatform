import {defineEventHandler,getHeader,setHeader,readBody,createError} from 'h3'
import {prisma} from '~~/server/utils/prisma'
import {requirePermission} from '~~/server/services/access-control.service'
import {writeAuditEvent,buildCreateAuditDelta} from '~~/server/utils/auditLog'
import {REVIEWED_DOCUMENTS_RESOURCE as RRD, REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE as DICT} from '~~/shared/lab-reviewed-documents/catalog'
import {manufacturerAuditActor,parseManufacturerInput,assertManufacturerNameAvailable} from '~~/server/services/lab/manufacturer-api.service'
import {saveDictionary,recordDictionary,invalid,idOf,textOf} from '~~/server/services/lab/reviewed-documents/dictionaries'

const LAB='lab.manufacturers'
export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store')
  if(event.context.externalSessionRevoked)throw createError({statusCode:401})
  if(getHeader(event,'x-space-rrd')!=='1')throw createError({statusCode:403})
  await requirePermission(event,RRD,'VIEW')
  await requirePermission(event,DICT,'VIEW')
  await requirePermission(event,LAB,'VIEW')
  const body=await readBody(event)
  if(!body||typeof body!=='object'||Array.isArray(body))return invalid('Проверьте данные организации.')
  const id=body.id==null?undefined:idOf(body.id)
  const action=id?'UPDATE':'CREATE'
  const permit=await requirePermission(event,DICT,action)
  const createSource=body.createSource===true
  if(createSource)await requirePermission(event,LAB,'CREATE')
  const name=textOf(body.name)
  if(createSource&&(!body.isManufacturer||body.manufacturerId!=null))return invalid('Выберите один способ добавления производителя.')
  try{
    return await prisma.$transaction(async tx=>{
      const old=id?await tx.labReviewCounterparty.findUnique({where:{id},select:{updatedAt:true,manufacturerId:true}}):null
      if(id&&(!old||body.updatedAt!==old.updatedAt.toISOString()))return invalid('Организация изменилась. Обновите список.',409)
      let manufacturerId=body.manufacturerId==null?null:idOf(body.manufacturerId)
      if(createSource){
        if(old?.manufacturerId)return invalid('Сначала проверьте существующую связь с входным контролем.',409)
        const input=parseManufacturerInput({name,note:body.note})
        await assertManufacturerNameAvailable(tx,name)
        const identity=await manufacturerAuditActor(tx,permit.userId)
        const data={name,note:input.note??null,authorEmail:identity.actorEmail}
        const maker=await tx.manufacturer.create({data})
        manufacturerId=maker.id
        await writeAuditEvent({event,db:tx,...identity,category:'DATA',action:'CREATE',result:'SUCCESS',resourceKey:LAB,
          entityType:'Manufacturer',entityId:maker.id,note:'Добавлен производитель из справочника организаций УЛК',
          changes:buildCreateAuditDelta({name,note:maker.note},['name','note'])})
      }
      if(!manufacturerId&&!old?.manufacturerId&&await tx.manufacturer.findFirst({
        where:{name:{equals:name,mode:'insensitive'},deletedAt:null,reviewedDocumentCounterparty:null,secondaryRrdSource:null},select:{id:true}
      }))return invalid('В справочнике уже есть такой производитель. Откройте его строку и назначьте роли.',409)
      const {before,after,entity}=await saveDictionary(tx,'counterparties',{
        id,name,isManufacturer:body.isManufacturer,isSupplier:body.isSupplier,isContractor:body.isContractor,
        isActive:body.isActive,manufacturerId
      })
      await recordDictionary(event,tx,action,'Организация УЛК',entity,after.id,before??undefined,after,
        id?'rrd.dictionary.update':'rrd.dictionary.create')
      return {success:true,id:after.id}
    },{isolationLevel:'Serializable',maxWait:5000,timeout:15000})
  }catch(e:unknown){
    if(['P2002','P2003','P2034'].includes((e as {code?:string})?.code||''))return invalid('Имя или связь уже используется либо запись изменилась. Обновите список.',409)
    throw e
  }
})
