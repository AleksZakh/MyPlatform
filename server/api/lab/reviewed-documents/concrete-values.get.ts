import { defineEventHandler, setHeader, getQuery, createError } from 'h3'
import { prisma } from '~~/server/utils/prisma'
import { requirePermission } from '~~/server/services/access-control.service'
import { REVIEWED_DOCUMENTS_RESOURCE as RRD, REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE as DICT } from '~~/shared/lab-reviewed-documents/catalog'
import { emptyCatalog, type Axis } from '~~/shared/lab-reviewed-documents/concrete'
import { readAuditedDictionary } from '~~/server/services/lab/reviewed-documents/dictionaries'

export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store')
  if(event.context.externalSessionRevoked)throw createError({statusCode:401})
  await requirePermission(event,RRD,'VIEW')
  if(getQuery(event).manage==='1'){
    await requirePermission(event,DICT,'VIEW')
    return readAuditedDictionary(event,prisma,async db=>{
      const rows=await db.rrdConcreteValue.findMany({orderBy:[{axis:'asc'},{value:'asc'}]})
      return rows.map(row=>({...row,value:row.value.toString().replace('.',',')}))
    },'Характеристики бетонных смесей. Список № 11','rrd.dictionary.query')
  }
  await requirePermission(event,RRD,'CREATE')
  const catalog=emptyCatalog()
  const rows=await prisma.rrdConcreteValue.findMany({
    where:{isActive:true},select:{axis:true,value:true},orderBy:[{axis:'asc'},{value:'asc'}]
  })
  for(const row of rows)catalog[row.axis as Axis].push(row.value.toString().replace('.',','))
  return catalog
})
