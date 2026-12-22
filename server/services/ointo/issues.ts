import {currentDue,journalFilter} from './loan-status'
import {createHash} from 'node:crypto'
import {Prisma} from '@prisma/client'
import {getHeader,getQuery,readBody,setHeader,type H3Event} from 'h3'
import {z} from 'zod'
import {prisma} from '../../utils/prisma'
import {writeAuditEvent,buildCreateAuditDelta,computeAuditDelta} from '../../utils/auditLog'
import {requirePermission} from '../access-control.service'
import {lock} from './registry'
import {expandRoots,allocate,reject} from './issue-plan'
import {issueSchema,postSchema,type IssueInput,type IssuePreview,type AvailableAsset,type IssuePage,type LotChoice,type AssetLine} from '../../../shared/ointo-issues'
import {moscowDay} from '../../../shared/ointo-metrology'
import {OINTO_REGISTRY_RESOURCE as resource} from '../../../shared/ointo-registry'

type Tx=Prisma.TransactionClient
const sha=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
const date=(v:Date)=>v.toISOString().slice(0,10)
const person={select:{login:true,fullName:true}}
const label=(p:{login:string|null;fullName:string|null}|null)=>p?.fullName||p?.login||'—'
const page=z.string().regex(/^[1-9]\d{0,5}$/).default('1').transform(Number)
const query=z.string().trim().max(200).default('')
const search=(q:string)=>({contains:q.replace(/[\\_%]/g,'\\$&'),mode:'insensitive' as const})
const ident=z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(z.number().max(2147483647))
async function view(event:H3Event){
  setHeader(event,'Cache-Control','private, no-store')
  if(event.context.externalSessionRevoked)reject('Войдите повторно',401)
  await requirePermission(event,'ointo.section','VIEW')
  await requirePermission(event,resource,'VIEW')
}
export async function editor(event:H3Event){
  await view(event)
  await requirePermission(event,resource,'CREATE')
  return requirePermission(event,resource,'UPDATE')
}
const assignment={holder:person,mol:person,location:{select:{name:true}}}
const assetInclude={
  catalogItem:{select:{name:true,trackingMode:true,isActive:true}},
  accountingAsset:{select:{inventoryNumber:true}},
  assignments:{where:{endedAt:null},include:assignment,take:2}
} as const
type Equipment=Prisma.OintoAssetGetPayload<{include:typeof assetInclude}>
function describe(a:Equipment):AvailableAsset{
  const old=a.assignments[0]
  return {id:a.id,name:a.catalogItem.name,code:a.equipmentCode,inventory:a.accountingAsset?.inventoryNumber??null,
    serial:a.serialNumber,holder:label(old?.holder??null),location:old?.location?.name||'—',mol:label(old?.mol??null)}
}
async function stock(tx:Tx,locationId:number,catalogItemId:number,write:boolean){
  const rows=await tx.$queryRaw<(LotChoice & {precision:number;location:string})[]>`
    SELECT l.id,l."lotNo" AS number,l."itemName" AS name,l.symbol AS unit,
      u."decimalPlaces" AS precision,p.name AS location,s.quantity::text AS balance,
      to_char(r."receivedOn",'YYYY-MM-DD') AS day
    FROM ointo_stock_balances s
    JOIN ointo_receipt_lines l ON l.id=s."lotId"
    JOIN ointo_receipts r ON r.id=l."receiptId"
    JOIN ointo_locations p ON p.id=s."locationId"
    JOIN ointo_catalog_items c ON c.id=l."catalogItemId"
    JOIN ointo_units u ON u.id=l."unitId"
    WHERE s."locationId"=${locationId} AND c.id=${catalogItemId} AND s.quantity>0
      AND l."lotNo" IS NOT NULL AND c."trackingMode"='QUANTITY'
      AND c."isActive" AND p."isActive" AND u."isActive" AND c."unitId"=l."unitId"
    ORDER BY r."receivedOn",r.id,l.position,l.id
    ${write?Prisma.sql`FOR UPDATE OF s FOR SHARE OF c,u,p`:Prisma.empty}`
  return rows.map(r=>({...r,balance:new Prisma.Decimal(r.balance).toFixed()}))
}
const options=z.discriminatedUnion('mode',[
  z.object({mode:z.literal('LOAN'),q:query,page}).strict(),
  z.object({mode:z.literal('CONSUME'),locationId:ident,catalogItemId:ident}).strict()
])
export async function issueOptions(event:H3Event){
  await editor(event)
  const parsed=options.safeParse(getQuery(event))
  if(!parsed.success)return reject('Проверьте параметры подбора.',400)
  const p=parsed.data
  if(p.mode==='CONSUME')return {lots:await stock(prisma,p.locationId,p.catalogItemId,false)}
  const find=search(p.q)
  const where:Prisma.OintoAssetWhereInput={
    parentLinks:{none:{endedAt:null}},issueHistory:{none:{loan:{isNot:null}}},
    assignments:{some:{endedAt:null}},catalogItem:{trackingMode:'SERIAL',isActive:true},
    OR:p.q?[{equipmentCode:find},{serialNumber:find},{accountingAsset:{inventoryNumber:find}},
      {catalogItem:{name:find}},{assignments:{some:{endedAt:null,holder:{fullName:find}}}}]:undefined
  }
  const rows=await prisma.ointoAsset.findMany({where,include:assetInclude,orderBy:[{equipmentCode:'asc'},{id:'asc'}],take:11,skip:(p.page-1)*10})
  return {rows:rows.slice(0,10).map(describe),more:rows.length>10}
}
async function build(tx:Tx,d:IssueInput,write:boolean){
  const [user]=await tx.$queryRaw<{name:string}[]>`
    SELECT concat_ws(' · ',nullif("fullName",''),login) AS name FROM app_users
    WHERE id=${d.recipientId} AND "authType"='DOMAIN' AND status='ACTIVE'
      AND "deletedAt" IS NULL AND nullif(btrim(login),'') IS NOT NULL ${write?Prisma.sql`FOR SHARE`:Prisma.empty}`
  if(!user)return reject('Выберите активного доменного сотрудника.')
  const [clock]=await tx.$queryRaw<{at:Date}[]>`SELECT clock_timestamp()::timestamptz(3) AS at`
  const at=clock!.at, day=moscowDay(at)
  const data:Omit<IssuePreview,'digest'>={day,recipient:user.name,dueDate:null,location:'',assets:[],lots:[]}
  const changes:{line:AssetLine;version:number;old:Equipment['assignments'][number]}[]=[]
  if(d.mode==='LOAN'){
    if(d.dueDate<day)reject('Срок возврата уже прошёл. Проверьте дату.',400)
    data.dueDate=d.dueDate
    const edges=await tx.ointoAssetComposition.findMany({where:{endedAt:null},select:{parentId:true,childId:true},orderBy:{id:'asc'}})
    const expanded=expandRoots(d.assetIds,edges)
    const ids=expanded.map(x=>x.id)
    if(write){
      await tx.$queryRaw`SELECT id FROM ointo_assets WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`
      await tx.$queryRaw`SELECT id FROM ointo_asset_assignments WHERE "assetId" IN (${Prisma.join(ids)}) AND "endedAt" IS NULL ORDER BY id FOR UPDATE`
    }
    if(await tx.ointoOpenLoan.count({where:{assetId:{in:ids}}}))reject('Оборудование или компонент уже выданы. Обновите список.')
    const assets=await tx.ointoAsset.findMany({where:{id:{in:ids}},include:assetInclude})
    for(const {id,rootId} of expanded){
      const a=assets.find(r=>r.id===id)
      if(!a||a.assignments.length!==1||!a.catalogItem.isActive||a.catalogItem.trackingMode!=='SERIAL')
        return reject('Проверьте текущие назначения и номенклатуру всех компонентов.')
      const old=a.assignments[0]!
      if(old.startedAt>=at)reject('Проверьте дату текущего назначения.')
      const line={...describe(a),rootId}
      changes.push({line,version:a.version,old})
      data.assets.push(line)
    }
  }else{
    const lots=await stock(tx,d.locationId,d.catalogItemId,write)
    if(!lots.length)return reject('На этом складе нет доступных партий материала.')
    data.location=lots[0]!.location
    data.lots=allocate(lots,d.quantity,d.lotId,lots[0]!.precision)
    if(data.lots.length>250)reject('Разделите выдачу на документы до 250 партий.')
  }
  const digest=sha([d,data,changes.map(c=>[c.version,c.old.id])])
  return {at,changes,preview:{...data,digest}}
}
async function input(event:H3Event){
  if(getHeader(event,'x-oito-issue')!=='1')reject('Неверный запрос.',403)
  return readBody(event)
}
export async function previewIssue(event:H3Event){
  await editor(event)
  const parsed=issueSchema.safeParse(await input(event))
  if(!parsed.success)return reject('Проверьте получателя, позиции и дату или количество.',400)
  return prisma.$transaction(async tx=>(await build(tx,parsed.data,false)).preview,
    {isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead})
}
export async function postIssue(event:H3Event){
  const actor=await editor(event)
  const parsed=postSchema.safeParse(await input(event))
  if(!parsed.success)return reject('Сначала проверьте выдачу.',400)
  const {draft:d,digest}=parsed.data
  const requestHash=sha(parsed.data)
  try{
    return await prisma.$transaction(async tx=>{
      await lock(tx)
      const prior=await tx.ointoIssue.findUnique({where:{requestKey:d.requestKey}})
      if(prior){
        if(prior.actorId!==actor.userId||prior.requestHash!==requestHash)reject('Этот ключ уже использован. Проверьте журнал.')
        return {id:prior.id,repeated:true}
      }
      const {at,changes,preview}=await build(tx,d,true)
      if(preview.digest!==digest)reject('Данные изменились после проверки. Проверьте выдачу заново.')
      const header={issuedAt:at,recipientId:d.recipientId,recipientName:preview.recipient,actorId:actor.userId,
        locationId:d.mode==='CONSUME'?d.locationId:null,dueDate:preview.dueDate?new Date(preview.dueDate):null,note:d.note||null}
      const issue=await tx.ointoIssue.create({data:{...header,requestKey:d.requestKey,requestHash}})
      const issueId=issue.id
      for(const {line,old,version} of changes){
        const assetId=line.id
        const closed=await tx.ointoAssetAssignment.updateMany({where:{id:old.id,endedAt:null},data:{endedAt:at}})
        const updated=await tx.ointoAsset.updateMany({where:{id:assetId,version},data:{version:{increment:1}}})
        if(closed.count!==1||updated.count!==1)reject('Карточка изменилась. Обновите список.')
        const {molId,departmentId,orgDepartmentId,locationId,territoryId,statusId}=old
        const next=await tx.ointoAssetAssignment.create({data:{
          assetId,startedAt:at,holderId:d.recipientId,molId,departmentId,orgDepartmentId,locationId,territoryId,statusId}})
        await tx.ointoIssueAsset.create({data:{issueId,assetId,rootId:line.rootId,beforeId:old.id,afterId:next.id,
          itemName:line.name,equipmentCode:line.code,serialNumber:line.serial,inventoryNumber:line.inventory}})
        await tx.ointoOpenLoan.create({data:{assetId,issueId}})
        await writeAuditEvent({event,db:tx,category:'DATA',result:'SUCCESS',action:'UPDATE',
          actorUserId:actor.userId,actorLogin:actor.login,resourceKey:resource,entityType:'OintoAsset',entityId:assetId,
          note:'ОИТО · Выдача № '+issueId,changes:computeAuditDelta(
            {holderId:old.holderId,assignmentId:old.id},{holderId:d.recipientId,assignmentId:next.id})})
      }
      if(d.mode==='CONSUME'){
        for(const item of preview.lots){
          const qty=new Prisma.Decimal(item.quantity)
          const changed=await tx.ointoStockBalance.updateMany({
            where:{lotId:item.id,locationId:d.locationId,quantity:{gte:qty}},data:{quantity:{decrement:qty}}})
          if(changed.count!==1)reject('Остаток изменился. Повторите проверку.')
          await tx.ointoIssueLot.create({data:{issueId,lotId:item.id,quantity:qty,manual:d.lotId!==null}})
        }
      }
      const fields={...header,assets:changes.length,lots:preview.lots.length}
      await writeAuditEvent({event,db:tx,category:'DATA',result:'SUCCESS',action:'CREATE',actorUserId:actor.userId,
        actorLogin:actor.login,resourceKey:resource,entityType:'OintoIssue',entityId:issueId,
        note:'ОИТО · Выдача № '+issueId,changes:buildCreateAuditDelta(fields,Object.keys(fields))})
      return {id:issueId,repeated:false}
    },{timeout:30000,maxWait:5000})
  }catch(e){
    if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2003','P2004','P2034'].includes(e.code))
      return reject('Не удалось провести выдачу. Проверьте состав и остатки заново.')
    throw e
  }
}

const filters=z.object({q:query,page,id:ident.optional(),
  mode:z.enum(['all','active','overdue','today','materials','partial','closed','soon']).default('all')}).strict()
export async function issueJournal(event:H3Event):Promise<IssuePage>{
  await view(event)
  const parsed=filters.safeParse(getQuery(event))
  if(!parsed.success)return reject('Проверьте параметры поиска.',400)
  const {q,mode,id}=parsed.data
  const today=moscowDay()
  const find=search(q)
  const where:Prisma.OintoIssueWhereInput={
    id,
    AND:[journalFilter(mode,today)],
    OR:q?[...(/^[1-9]\d{0,8}$/.test(q)?[{id:Number(q)}]:[]),
      {recipientName:find},{location:{name:find}},{assets:{some:{OR:[
        {itemName:find},{equipmentCode:find},{inventoryNumber:find},{serialNumber:find}]}}},
      {lots:{some:{lot:{OR:[{lotNo:find},{itemName:find}]}}}}]:undefined
  }
  return prisma.$transaction(async tx=>{
    const total=await tx.ointoIssue.count({where})
    const pages=Math.max(1,Math.ceil(total/20)), current=Math.min(pages,parsed.data.page)
    const docs=await tx.ointoIssue.findMany({where,orderBy:{id:'desc'},skip:(current-1)*20,take:20,include:{
      actor:person,location:{select:{name:true}},
      loanActions:{orderBy:{id:'desc'},include:{actor:person,returned:{orderBy:{assetId:'asc'},include:{target:{include:{holder:person}}}}}},
      assets:{orderBy:[{rootId:'asc'},{assetId:'asc'}],include:{loan:true,before:{include:assignment}}},
      lots:{orderBy:{lotId:'asc'},include:{lot:{include:{receipt:{select:{receivedOn:true}}}}}}
    }})
    const rows=docs.map(r=>({
      id:r.id,at:r.issuedAt.toISOString(),day:moscowDay(r.issuedAt),dueDate:r.dueDate?date(currentDue(r)!):null,
      initialDue:r.dueDate?date(r.dueDate):null,revision:r.loanActions[0]?.id??0,
      outstanding:r.assets.filter(a=>a.loan!==null).length,
      history:r.loanActions.map(a=>({id:a.id,at:a.postedAt.toISOString(),actor:label(a.actor),
        previous:date(a.previousDueDate),due:a.newDueDate?date(a.newDueDate):null,reason:a.reason||'',
        items:a.returned.map(i=>({id:i.assetId,holder:label(i.target.holder)}))})),
      recipient:r.recipientName,actor:label(r.actor),note:r.note||'',location:r.location?.name||'',
      active:r.assets.some(a=>a.loan!==null),manual:r.lots.some(l=>l.manual),
      assets:r.assets.map(a=>({id:a.assetId,rootId:a.rootId,onLoan:a.loan!==null,name:a.itemName,code:a.equipmentCode,
        inventory:a.inventoryNumber,serial:a.serialNumber,holder:label(a.before.holder),mol:label(a.before.mol),
        location:a.before.location?.name||'—'})),
      lots:r.lots.map(l=>({id:l.lotId,number:l.lot.lotNo!,day:date(l.lot.receipt.receivedOn),name:l.lot.itemName,
        unit:l.lot.symbol,quantity:l.quantity.toFixed(),balance:''}))
    }))
    const count=(key:string)=>tx.ointoIssue.count({where:journalFilter(key,today)})
    const counts={active:await count('active'),overdue:await count('overdue'),today:await count('today'),soon:await count('soon')}
    return {rows,total,page:current,pages,today,counts}
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead})
}
