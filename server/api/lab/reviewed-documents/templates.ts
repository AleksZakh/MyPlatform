import {defineEventHandler,getMethod,getHeader,setHeader,getQuery,readBody,createError} from 'h3'
import {prisma} from '~~/server/utils/prisma'
import {requirePermission} from '~~/server/services/access-control.service'
import {REVIEWED_DOCUMENTS_RESOURCE as RESOURCE} from '~~/shared/lab-reviewed-documents/catalog'
import {registryFilterQuery} from '~~/shared/lab-reviewed-documents/registry'
import {cleanDraft} from '~~/shared/lab-reviewed-documents/filter-template'
import {registryQuery} from '~~/server/services/lab/reviewed-documents/registry'
import {readReview,recordReview} from '~~/server/services/lab/reviewed-documents/records'

export default defineEventHandler(async event=>{
  setHeader(event,'Cache-Control','private, no-store')
  if(event.context.externalSessionRevoked)throw createError({statusCode:401})
  const {userId:ownerId}=await requirePermission(event,RESOURCE,'VIEW')
  if(!ownerId||event.context.usageActor?.id!==ownerId)throw createError({statusCode:401})
  let fullView=false
  try{await requirePermission(event,RESOURCE,'CREATE',{auditDenial:false});fullView=true}
  catch(e:any){if(e?.statusCode!==403)throw e}
  if(getMethod(event)==='GET'){
    const q=getQuery(event)
    const mine=q.onlyMine==='1'||q.defaults==='1'
    return readReview(event,prisma,async()=>{
      const rows=await prisma.rrdFilterTemplate.findMany({
        where:{fullView,...(mine?{ownerId}:{OR:[{ownerId},{shared:true}]}),...(q.defaults==='1'?{isDefault:true}:{})},
        orderBy:[{updatedAt:'desc'},{id:'desc'}]
      })
      return rows.map(r=>({id:r.id,mine:r.ownerId===ownerId,name:r.name,shared:r.shared,isDefault:r.ownerId===ownerId&&r.isDefault,...cleanDraft(r.data,fullView)}))
    },'Просмотр шаблонов фильтра РРД','rrd.filter.templates')
  }
  if(getMethod(event)!=='POST')throw createError({statusCode:405})
  if(getHeader(event,'x-space-rrd')!=='1')throw createError({statusCode:403})
  const raw=await readBody(event)
  const name=typeof raw?.name==='string'?raw.name.trim():''
  if(!name||name.length>120||JSON.stringify(raw).length>20000)throw createError({statusCode:400,message:'Проверьте название и параметры шаблона.'})
  let data
  try{data=cleanDraft(raw,fullView)}catch{throw createError({statusCode:400,message:'Некорректный шаблон.'})}
  registryQuery(registryFilterQuery(data.filters,data.choices,fullView),fullView)
  const values={data,isDefault:raw.isDefault===true,shared:raw.shared===true}
  return prisma.$transaction(async db=>{
    const where={ownerId_fullView_name:{ownerId,fullView,name}}
    const previous=await db.rrdFilterTemplate.findUnique({where})
    if(previous && raw.id!==previous.id)throw createError({statusCode:409,message:'Шаблон с таким именем уже есть. Выберите его для изменения.'})
    if(values.isDefault)await db.rrdFilterTemplate.updateMany({where:{ownerId,fullView,isDefault:true},data:{isDefault:false}})
    const saved=previous?await db.rrdFilterTemplate.update({where,data:values})
      :await db.rrdFilterTemplate.create({data:{ownerId,fullView,name,...values}})
    await recordReview(event,db,previous?'UPDATE':'CREATE','Сохранён шаблон фильтра РРД','rrd.filter.template.save')
    return {id:saved.id}
  },{isolationLevel:'Serializable'})
})
