import { readServiceInput, saveDocuments } from './metro-documents'
import { Prisma } from '@prisma/client'
import { createError, getRouterParam, setHeader, type H3Event } from 'h3'
import { prisma } from '../../utils/prisma'
import { writeAuditEvent, buildCreateAuditDelta } from '../../utils/auditLog'
import { requirePermission } from '../access-control.service'
import { OINTO_REGISTRY_RESOURCE as resource } from '../../../shared/ointo-registry'
import { moscowDay, nearest, type Due, type MetroData } from '../../../shared/ointo-metrology'
import { RegistryInputError, routeId } from './registry-input'
import { metroInput } from './metrology-input'

const iso=(d:Date)=>d.toISOString().slice(0,10)
const optional=(d:Date|null)=>d?iso(d):null
const utc=(s:string)=>new Date(s+'T00:00:00Z')
const conflict=(message:string):never=>{throw createError({statusCode:409,message})}
const bad=(message:string):never=>{throw createError({statusCode:400,message})}
async function access(event:H3Event) {
  setHeader(event,'Cache-Control','private, no-store')
  if(event.context.externalSessionRevoked)throw createError({statusCode:401})
  await requirePermission(event,'ointo.section','VIEW')
  await requirePermission(event,resource,'VIEW')
  try{return routeId(getRouterParam(event,'id'))}catch{return bad('Некорректный код карточки.')}
}
async function checkAsset(tx:Prisma.TransactionClient,id:number) {
  if(!await tx.ointoAsset.findUnique({where:{id},select:{id:true}}))
    throw createError({statusCode:404,message:'Оборудование не найдено.'})
}

// One indexed lookup per period, one SQL round trip for the whole visible page.
export async function withDeadlines<T extends {id:number}>(tx:Prisma.TransactionClient,rows:T[]) {
  if(!rows.length)return []
  const day=moscowDay()
  const list=await tx.$queryRaw<(Due & {assetId:number})[]>`
    SELECT s."assetId", t.name AS type, s."isSuspended" AS suspended,
      to_char(CASE WHEN s."isSuspended" THEN NULL WHEN r.id IS NULL THEN s."initialDueDate"
              ELSE r."nextDueDate" END,'YYYY-MM-DD') AS due
    FROM public.ointo_maintenance_schedules s JOIN public.ointo_maintenance_types t ON t.id=s."typeId"
    LEFT JOIN LATERAL (
      SELECT m.id,m."nextDueDate" FROM public.ointo_maintenance_records m
       WHERE m."scheduleId"=s.id AND NOT EXISTS (
         SELECT 1 FROM public.ointo_maintenance_records c WHERE c."supersedesId"=m.id)
       ORDER BY m."performedDate" DESC,m.id DESC LIMIT 1
    ) r ON true WHERE s."assetId" IN (${Prisma.join(rows.map(x=>x.id))})
      AND s."effectiveFrom"<=${day}::date AND (s."effectiveTo" IS NULL OR s."effectiveTo">${day}::date)`
  return rows.map(row=>({...row,maintenance:nearest(list.filter(s=>s.assetId===row.id))}))
}

export async function getMetrology(event:H3Event):Promise<MetroData> {
  const assetId=await access(event)
  return prisma.$transaction(async tx=>{
    await checkAsset(tx,assetId)
    const types=await tx.ointoMaintenanceType.findMany({where:{isActive:true},orderBy:{name:'asc'},select:{id:true,name:true,isActive:true}})
    const schedules=await tx.ointoMaintenanceSchedule.findMany({where:{assetId},orderBy:[{effectiveFrom:'desc'},{id:'desc'}],
      include:{type:{select:{name:true}},records:{orderBy:[{performedDate:'desc'},{id:'desc'}],
        include:{author:{select:{fullName:true,login:true}},correctedBy:{select:{id:true}},documents:{select:{attachmentId:true}}}}}})
    const certificates=await tx.ointoAssetAttachment.findMany({where:{assetId,kind:'CERTIFICATE'},
      orderBy:{id:'desc'},select:{id:true,originalName:true}})
    return {today:moscowDay(), certificates, types,periods:schedules.map(s=>({
      id:s.id,typeId:s.typeId,name:s.type.name,version:s.version,intervalMonths:s.intervalMonths,
      effectiveFrom:iso(s.effectiveFrom),effectiveTo:optional(s.effectiveTo),initialDueDate:optional(s.initialDueDate),
      isSuspended:s.isSuspended,suspensionReason:s.suspensionReason,
      records:s.records.map(r=>({id:r.id,performedDate:iso(r.performedDate),nextDueDate:optional(r.nextDueDate),
        referenceNumber:r.referenceNumber,organization:r.organization,result:r.result,validUntil:optional(r.validUntil),
        note:r.note,correctionReason:r.correctionReason,supersedesId:r.supersedesId,correctedById:r.correctedBy?.id??null,
        createdAt:r.createdAt.toISOString(),imported:!!r.importRunId,author:r.author?.fullName||r.author?.login||(r.importRunId?'Импорт':'—'),
        attachmentIds:r.documents.map(x=>x.attachmentId)}))
    }))}
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead})
}
export async function postMetrology(event:H3Event) {
  const assetId=await access(event)
  try{
    const request=await readServiceInput(event)
    const input=metroInput(request.record,moscowDay())
    const action=input.supersedesId?'UPDATE':'CREATE'
    const actor=await requirePermission(event,resource,action)
    const performedDate=utc(input.performedDate)
    return await prisma.$transaction(async tx=>{
      await checkAsset(tx,assetId)
      const type=await tx.ointoMaintenanceType.findUnique({where:{id:input.typeId}})
      if(!type || (!type.isActive && !input.supersedesId))return conflict('Вид обслуживания недоступен.')
      let scheduleId=input.scheduleId
      let previousId:number|null=null
      if(scheduleId){
        const locked=await tx.$queryRaw<{id:number}[]>`SELECT id FROM public.ointo_maintenance_schedules
          WHERE id=${scheduleId} AND "assetId"=${assetId} FOR UPDATE`
        if(!locked.length)return conflict('График не найден в этой карточке.')
        const s=await tx.ointoMaintenanceSchedule.findUnique({where:{id:scheduleId}})
        if(!s||s.version!==input.version||s.typeId!==input.typeId||s.intervalMonths!==input.intervalMonths)
          return conflict('График изменился. Обновите вкладку и повторите операцию.')
        if(s.isSuspended||performedDate<s.effectiveFrom||(s.effectiveTo&&performedDate>=s.effectiveTo))
          return bad('Дата не попадает в действующий период графика.')
        if(input.supersedesId){
          const old=await tx.ointoMaintenanceRecord.findFirst({where:{id:input.supersedesId,assetId,scheduleId,correctedBy:null},
            select:{id:true}})
          if(!old)return conflict('Исходная запись уже исправлена или относится к другому графику.')
          previousId=old.id
        }
        const duplicate=await tx.ointoMaintenanceRecord.findFirst({where:{scheduleId,performedDate,correctedBy:null,
          ...(previousId?{id:{not:previousId}}:{})},select:{id:true}})
        if(duplicate)return conflict('На эту дату уже есть запись. Используйте «Исправить».')
      }else{
        const overlap=await tx.ointoMaintenanceSchedule.findFirst({
          where:{assetId,typeId:input.typeId,OR:[{effectiveTo:null},{effectiveTo:{gt:performedDate}}]},select:{id:true}})
        if(overlap)return conflict('На эту дату уже есть график выбранного вида. Проверьте историю.')
        const s=await tx.ointoMaintenanceSchedule.create({data:{assetId,typeId:input.typeId,
          effectiveFrom:performedDate,intervalMonths:input.intervalMonths,authorUserId:actor.userId}})
        scheduleId=s.id
      }
      const record=await tx.ointoMaintenanceRecord.create({data:{scheduleId,assetId,performedDate,
        nextDueDate:input.nextDueDate?utc(input.nextDueDate):null,validUntil:input.validUntil?utc(input.validUntil):null,
        organization:input.organization,referenceNumber:input.referenceNumber,result:input.result,note:input.note,
        supersedesId:previousId,correctionReason:input.correctionReason,authorUserId:actor.userId}})
      const attachments=await saveDocuments(tx,assetId,record.id,previousId,request.ids,request.file)
      const delta={attachments,scheduleId,recordId:record.id,typeId:input.typeId,performedDate:input.performedDate,nextDueDate:input.nextDueDate,supersedesId:previousId}
      await writeAuditEvent({event,db:tx,category:'DATA',result:'SUCCESS',action,resourceKey:resource,entityType:'OintoAsset',entityId:assetId,
        actorUserId:actor.userId,actorLogin:actor.login,note:previousId?'ОИТО. Исправление метрологической записи':'ОИТО. Метрологическое обслуживание',
        changes:buildCreateAuditDelta(delta,Object.keys(delta))})
      return {id:record.id,scheduleId}
    },{maxWait:5000,timeout:15000,isolationLevel:Prisma.TransactionIsolationLevel.Serializable})
  }catch(e){
    if(e instanceof RegistryInputError)return bad(e.message)
    // Prisma 6 surfaces the PostgreSQL exclusion constraint as an unknown error.
    if(e instanceof Prisma.PrismaClientUnknownRequestError && e.message.includes('23P01') && e.message.includes('oito_ms_no_overlap'))
      return conflict('График уже создан. Обновите вкладку.')
    if(e instanceof Prisma.PrismaClientKnownRequestError){
      const pg=String(e.meta?.code||'')
      if(['P2002','P2003','P2004','P2034'].includes(e.code)||['40001','23505','23P01','23514'].includes(pg))
        return conflict('Изменение конфликтует с графиком или историей. Обновите вкладку.')
    }
    throw e
  }
}
