import { defineEventHandler,getQuery,setHeader,createError } from 'h3'
import { prisma } from '~~/server/utils/prisma'
import { requirePermission } from '~~/server/services/access-control.service'
import { REVIEWED_DOCUMENTS_RESOURCE as RRD, REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE as DICT } from '~~/shared/lab-reviewed-documents/catalog'
import { roles,type RoleFilter } from '~~/shared/lab-reviewed-documents/organizations'
import { organizationPage } from '~~/server/services/lab/reviewed-documents/organizations'
import { readAuditedDictionary } from '~~/server/services/lab/reviewed-documents/dictionaries'

export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store')
  if(event.context.externalSessionRevoked)throw createError({statusCode:401})
  await requirePermission(event,RRD,'VIEW')
  await requirePermission(event,DICT,'VIEW')
  await requirePermission(event,'lab.manufacturers','VIEW')
  const q=getQuery(event)
  const search=q.search??'',role=(q.role??'all') as RoleFilter,sort=q.sort??'asc'
  const page=Number(q.page??1),pageSize=Number(q.pageSize??25)
  if(!Number.isSafeInteger(page)||page<1||page>100000||![10,25,50].includes(pageSize)||
     !roles.includes(role)||typeof search!=='string'||search.length>500||search.includes('\0')||
     (sort!=='asc'&&sort!=='desc'))throw createError({statusCode:400})
  if(q.freeOnly==='1')return readAuditedDictionary(event,prisma,db=>db.manufacturer.findMany({
    where:{deletedAt:null,reviewedDocumentCounterparty:null,secondaryRrdSource:null,name:{contains:search.trim(),mode:'insensitive'}},
    select:{id:true,name:true},orderBy:[{name:'asc'},{id:'asc'}],take:26
  }),'Выбор производителя из входного контроля','rrd.dictionary.query')
  return readAuditedDictionary(event,prisma,db=>organizationPage(db,{page,pageSize,search:search.trim(),role,desc:sort==='desc'}),
    'Справочник УЛК. Организации','rrd.dictionary.query')
})
