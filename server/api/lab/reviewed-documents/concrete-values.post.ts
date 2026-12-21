import { defineEventHandler, getHeader, setHeader, readBody, createError } from 'h3'
import { prisma } from '~~/server/utils/prisma'
import { requirePermission } from '~~/server/services/access-control.service'
import { REVIEWED_DOCUMENTS_RESOURCE as RRD, REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE as DICT } from '~~/shared/lab-reviewed-documents/catalog'
import { axes, normalizeValue, valueAllowed, prefix, type Axis } from '~~/shared/lab-reviewed-documents/concrete'
import { idOf, invalid, recordDictionary } from '~~/server/services/lab/reviewed-documents/dictionaries'

export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store')
  if(event.context.externalSessionRevoked)throw createError({statusCode:401})
  if(getHeader(event,'x-space-rrd')!=='1')throw createError({statusCode:403})
  await requirePermission(event,RRD,'VIEW')
  await requirePermission(event,DICT,'VIEW')
  const body=await readBody(event)
  if(!body||typeof body!=='object'||Array.isArray(body))return invalid('Проверьте значение.')
  const id=body.id==null?undefined:idOf(body.id)
  const action=id?'UPDATE':'CREATE'
  await requirePermission(event,DICT,action)
  const axis=body.axis as Axis
  if(!axes.includes(axis)||typeof body.value!=='string'||body.value.length>20||!valueAllowed(axis,body.value))
    return invalid('Введите число в пределах диапазона характеристики.')
  const value=normalizeValue(axis,body.value)
  const isActive=id?body.isActive:true
  if(typeof isActive!=='boolean')return invalid('Укажите состояние строки.')
  const conflict=()=>invalid('Строка изменилась. Обновите список.',409)
  try{
    return await prisma.$transaction(async tx=>{
      const old=id?await tx.rrdConcreteValue.findUnique({where:{id}}):null
      const data={axis,value:value.replace(',','.'),isActive}
      if(id){
        if(!old||old.axis!==axis||old.version!==body.version)return conflict()
        const saved=await tx.rrdConcreteValue.updateMany({where:{id,version:old.version},data:{...data,version:{increment:1}}})
        if(saved.count!==1)return conflict()
      }
      const rowId=id??(await tx.rrdConcreteValue.create({data})).id
      const before=old?{axis:old.axis,value:old.value.toString().replace('.',','),isActive:old.isActive}:undefined
      await recordDictionary(event,tx,action,'Список № 11. '+prefix[axis]+value,'RrdConcreteValue',rowId,
        before,{axis,value,isActive},id?'rrd.dictionary.update':'rrd.dictionary.create')
      return {id:rowId}
    },{isolationLevel:'Serializable',maxWait:5000,timeout:15000})
  }catch(error:unknown){
    const code=(error as {code?:string})?.code
    if(code==='P2002')return invalid('Значение уже есть в списке. Проверьте также отключённые строки.',409)
    if(code==='P2034')return conflict()
    throw error
  }
})
