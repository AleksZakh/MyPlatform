import {createHash} from 'node:crypto'
import {Prisma} from '@prisma/client'
import {createError,getQuery,getHeader,setHeader,readBody,type H3Event} from 'h3'
import {z} from 'zod'
import {prisma} from '../../utils/prisma'
import {writeAuditEvent,buildCreateAuditDelta} from '../../utils/auditLog'
import {requirePermission} from '../access-control.service'
import {lock,registerAsset,validateAssignment} from './registry'
import {createInput,RegistryInputError} from './registry-input'
import {OINTO_REGISTRY_RESOURCE as RESOURCE} from '../../../shared/ointo-registry'
import {receiptSchema,problem,type JournalPage,type ReceiptView} from '../../../shared/ointo-receipts'
import {tripDay} from '../../../shared/utils/diagnostic-trips'

const fail=(message:string,statusCode=400):never=>{throw createError({statusCode,message})}
async function view(event:H3Event){
  setHeader(event,'Cache-Control','private, no-store')
  if(event.context.externalSessionRevoked)fail('Войдите в Space повторно',401)
  await requirePermission(event,'ointo.section','VIEW')
  await requirePermission(event,RESOURCE,'VIEW')
}
export async function postReceipt(event:H3Event){
  await view(event)
  if(getHeader(event,'x-oito-receipt')!=='1')return fail('Неверный запрос',403)
  const actor=await requirePermission(event,RESOURCE,'CREATE')
  const parsed=receiptSchema.safeParse(await readBody(event))
  if(!parsed.success)return fail(problem(parsed.error))
  const {requestKey,lines,receivedOn,...header}=parsed.data
  const requestHash=createHash('sha256').update(JSON.stringify(parsed.data)).digest('hex')
  try{
    return await prisma.$transaction(async tx=>{
      await lock(tx)
      const prior=await tx.ointoReceipt.findUnique({where:{requestKey}})
      if(prior){
        if(prior.actorId!==actor.userId||prior.requestHash!==requestHash)return fail('Этот запрос уже проведён с другими данными. Проверьте журнал.',409)
        return {id:prior.id,repeated:true}
      }
      const {locationId,molId,holderId,departmentId,orgDepartmentId,territoryId}=header
      const assignment={locationId,molId,holderId,departmentId,orgDepartmentId,territoryId,statusId:null}
      await validateAssignment(tx,assignment)
      const receipt=await tx.ointoReceipt.create({data:{...header,requestKey,requestHash,receivedOn:new Date(receivedOn),actorId:actor.userId}})
      const ids=[...new Set(lines.map(x=>x.catalogItemId))]
      const items=await tx.$queryRaw<{id:number;name:string;trackingMode:string;unitId:number;symbol:string;decimalPlaces:number}[]>`
        SELECT c.id,c.name,c."trackingMode",c."unitId",u.symbol,u."decimalPlaces"
        FROM ointo_catalog_items c JOIN ointo_units u ON c."unitId"=u.id
        WHERE c.id IN (${Prisma.join(ids)}) AND c."isActive" AND u."isActive" ORDER BY c.id FOR SHARE OF c,u`
      for(const [i,line] of lines.entries()){
        const position=i+1
        const item=items.find(c=>c.id===line.catalogItemId)
        if(!item||item.trackingMode!==line.mode)return fail('Строка '+position+'. Проверьте номенклатуру, способ учёта и единицу измерения.')
        const base={receiptId:receipt.id,position,catalogItemId:item.id,itemName:item.name,unitId:item.unitId,symbol:item.symbol}
        if(line.mode==='SERIAL'){
          const a=line.accounting
          const input=createInput({equipmentCode:line.equipmentCode,catalogItemId:item.id,serialNumber:line.serialNumber,
            accounting:a.mode==='new'?{mode:'new',data:{inventoryNumber:a.inventoryNumber,initialCost:a.initialCost,category:a.category}}:a,assignment})
          const {data:asset}=await registerAsset(tx,event,actor,input)
          await tx.ointoReceiptLine.create({data:{...base,assetId:asset.id,equipmentCode:asset.equipmentCode,
            serialNumber:asset.serialNumber,inventoryNumber:asset.inventoryNumber,quantity:1,unitCost:a.mode==='new'?a.initialCost:null}})
        }else{
          if((line.quantity.split('.')[1]?.length||0)>item.decimalPlaces)
            return fail('Строка '+position+'. Для «'+item.symbol+'» допустимо знаков после запятой — '+item.decimalPlaces+'.')
          const lotNo=line.lotNo||'П-'+receipt.id+'-'+position
          const lot=await tx.ointoReceiptLine.create({data:{...base,lotNo,quantity:line.quantity,unitCost:line.unitCost}})
          await tx.ointoStockBalance.create({data:{lotId:lot.id,locationId,quantity:lot.quantity}})
        }
      }
      const fields={receivedOn,...header,positions:lines.length}
      await writeAuditEvent({event,db:tx,actorUserId:actor.userId,actorLogin:actor.login,category:'DATA',result:'SUCCESS',
        action:'CREATE',resourceKey:RESOURCE,entityType:'OintoReceipt',entityId:receipt.id,
        note:'ОИТО · Проведено поступление № '+receipt.id,changes:buildCreateAuditDelta(fields,Object.keys(fields))})
      return {id:receipt.id,repeated:false}
    },{timeout:30000,maxWait:5000})
  }catch(e){
    if(e instanceof RegistryInputError)return fail(e.message)
    if(e instanceof Prisma.PrismaClientKnownRequestError){
      if(e.code==='P2002')return fail('Такой код оборудования, инвентарный номер или номер партии уже существует. Документ не проведён.',409)
      if(['P2003','P2004','P2034'].includes(e.code))return fail('Проверьте справочники и обновите данные. Документ не проведён.',409)
    }
    throw e
  }
}
const person={select:{login:true,fullName:true}}
const name={select:{name:true}}
const include={actor:person,mol:person,holder:person,location:name,department:name,territory:name,orgDepartment:name,
  lines:{orderBy:{position:'asc'},include:{balances:{select:{quantity:true}}}}} as const
const label=(p:{login:string|null;fullName:string|null}|null)=>p?.fullName||p?.login||'—'
function format(r:Prisma.OintoReceiptGetPayload<{include:typeof include}>):ReceiptView{
  return {id:r.id,receivedOn:r.receivedOn.toISOString().slice(0,10),postedAt:r.postedAt.toISOString(),
    supplier:r.supplier,documentNo:r.documentNo,note:r.note,actor:label(r.actor),location:r.location.name,
    mol:label(r.mol),holder:label(r.holder),department:r.department?.name||'',orgDepartment:r.orgDepartment?.name||'',territory:r.territory?.name||'',
    lines:r.lines.map(l=>({id:l.id,itemName:l.itemName,assetId:l.assetId,equipmentCode:l.equipmentCode,serialNumber:l.serialNumber,
      inventoryNumber:l.inventoryNumber,lotNo:l.lotNo,symbol:l.symbol,quantity:l.quantity.toFixed(),unitCost:l.unitCost?.toFixed()??null,
      balance:l.lotNo?l.balances.reduce((n,b)=>n.plus(b.quantity),new Prisma.Decimal(0)).toFixed():null}))}
}
const day=z.string().refine(x=>!x||tripDay(x)).default('')
const query=z.object({id:z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(z.number().max(2147483647)).optional(),page:z.string().regex(/^[1-9]\d{0,5}$/).default('1'),q:z.string().trim().max(200).default(''),
  from:day,to:day,mode:z.enum(['all','serial','lots']).default('all')}).strict()
export async function journal(event:H3Event):Promise<JournalPage>{
  await view(event)
  const params=query.safeParse(getQuery(event))
  if(!params.success)return fail('Проверьте параметры поиска')
  const {q,from,to,mode}=params.data
  if(from&&to&&from>to)return fail('Проверьте границы периода')
  const find={contains:q.replace(/[\\%_]/g,'\\$&'),mode:'insensitive' as const}
  const id=/^[1-9]\d{0,8}$/.test(q)?Number(q):undefined
  const where:Prisma.OintoReceiptWhereInput={
    id:params.data.id,receivedOn:{gte:from?new Date(from):undefined,lte:to?new Date(to):undefined},
    lines:mode==='all'?undefined:{some:{assetId:mode==='lots'?null:{not:null}}},
    OR:q?[...(id?[{id}]:[]),{supplier:find},{documentNo:find},{location:{name:find}},{mol:{fullName:find}},
      {holder:{fullName:find}},{lines:{some:{OR:[{itemName:find},{lotNo:find},{inventoryNumber:find},{equipmentCode:find},{serialNumber:find}]}}}]:undefined
  }
  const size=25
  return prisma.$transaction(async tx=>{
    const total=await tx.ointoReceipt.count({where})
    const page=Math.min(Number(params.data.page),Math.max(1,Math.ceil(total/size)))
    const docs=await tx.ointoReceipt.findMany({where,include,orderBy:[{receivedOn:'desc'},{id:'desc'}],skip:(page-1)*size,take:size})
    return {total,page,size,rows:docs.map(format)}
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead})
}
