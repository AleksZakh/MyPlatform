import {createHash} from 'node:crypto'
import {Prisma} from '@prisma/client'
import {getHeader,readBody,setHeader,type H3Event} from 'h3'
import {prisma} from '../../utils/prisma'
import {writeAuditEvent,buildCreateAuditDelta,computeAuditDelta} from '../../utils/auditLog'
import {requirePermission,getAccessActor} from '../access-control.service'
import {lock} from './registry'
import {editor} from './issues'
import {expandRoots,reject} from './issue-plan'
import {currentDue,journalFilter} from './loan-status'
import {moscowDay} from '../../../shared/ointo-metrology'
import {actionSchema,confirmSchema,extensionAllowed,type LoanDraft,type LoanPreview,type LoanNotice} from '../../../shared/ointo-returns'
import {OINTO_REGISTRY_RESOURCE as resource} from '../../../shared/ointo-registry'
import {normalizePreferences} from '../../../shared/utils/user-preferences'

const sha=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const iso=(d:Date)=>d.toISOString().slice(0,10)
const stale=()=>reject('Выдача изменилась. Закройте документ и обновите журнал.')
async function plan(tx:Prisma.TransactionClient,d:LoanDraft,write:boolean){
  if(write){
    await tx.$queryRaw`SELECT id FROM ointo_issues WHERE id=${d.issueId} FOR UPDATE`
    await tx.$queryRaw`SELECT "assetId" FROM ointo_open_loans WHERE "issueId"=${d.issueId} ORDER BY "assetId" FOR UPDATE`
  }
  const issue=await tx.ointoIssue.findUnique({where:{id:d.issueId},include:{
    loanActions:{orderBy:{id:'desc'},select:{id:true,newDueDate:true,postedAt:true}},
    assets:{where:{loan:{isNot:null}},orderBy:{assetId:'asc'},include:{before:{select:{holderId:true}}}}
  }})
  if(!issue?.dueDate||!issue.assets.length)return reject('По этому документу нет оборудования на руках.')
  if((issue.loanActions[0]?.id??0)!==d.revision)stale()
  const previous=iso(currentDue(issue)!)
  const roots=d.mode==='RETURN'?d.roots:issue.assets.filter(a=>a.assetId===a.rootId).map(a=>a.assetId)
  if(!roots.length||roots.some(id=>!issue.assets.some(a=>a.assetId===id&&a.rootId===id)))
    return reject('Выберите отдельный прибор или головную карточку действующего комплекта.')
  const selected=issue.assets.filter(a=>roots.includes(a.rootId))
  const edges=await tx.ointoAssetComposition.findMany({where:{endedAt:null},select:{parentId:true,childId:true}})
  const expanded=expandRoots(roots,edges)
  if(expanded.length!==selected.length||expanded.some(x=>!selected.some(a=>a.assetId===x.id&&a.rootId===x.rootId))
      ||(d.mode==='EXTEND'&&selected.length!==issue.assets.length))
    return reject('Состав комплекта расходится с выдачей. Сначала проверьте состав.')
  const ids=selected.map(l=>l.assetId)
  const former=Array.from(new Set(selected.flatMap(l=>l.before.holderId?[l.before.holderId]:[])))
  if(write){
    await tx.$queryRaw`SELECT id FROM ointo_assets WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`
    await tx.$queryRaw`SELECT id FROM ointo_asset_assignments WHERE "assetId" IN (${Prisma.join(ids)}) AND "endedAt" IS NULL ORDER BY id FOR UPDATE`
    if(former.length)await tx.$queryRaw`SELECT id FROM app_users WHERE id IN (${Prisma.join(former)}) ORDER BY id FOR SHARE`
  }
  const available=await tx.user.findMany({where:{id:{in:former},status:'ACTIVE',authType:'DOMAIN',deletedAt:null,login:{not:null}},
    select:{id:true,login:true,fullName:true}})
  const accounts=new Map(available.filter(x=>x.login?.trim()).map(u=>[u.id,u]))
  const assignments=await tx.ointoAssetAssignment.findMany({where:{assetId:{in:ids},endedAt:null},include:{asset:{select:{version:true}}}})
  const [clock]=await tx.$queryRaw<{at:Date}[]>`SELECT clock_timestamp()::timestamptz(3) AS at`
  const at=clock!.at,day=moscowDay(at)
  if(at<issue.issuedAt||at<(issue.loanActions[0]?.postedAt??issue.issuedAt))return reject('Проверьте время на сервере.')
  if(d.mode==='EXTEND'&&!extensionAllowed(previous,d.due,day))
    return reject('Новая дата должна быть позже действующего срока и не раньше сегодняшнего дня.',400)
  const changes=selected.map(a=>{
    const matches=assignments.filter(x=>x.assetId===a.assetId)
    const source=matches[0]
    if(matches.length!==1||!source||source.holderId!==issue.recipientId||source.startedAt>=at)
      return reject('Изменился владелец или период назначения. Проверьте карточку '+a.equipmentCode+'.')
    const formerId=a.before.holderId
    const restored=formerId?accounts.get(formerId):undefined
    const item={id:a.assetId,root:a.rootId,code:a.equipmentCode,name:a.itemName,
      restore:restored?.fullName||restored?.login||'Без владельца',inactive:!!formerId&&!restored}
    return {source,item,restoreId:restored?.id??null}
  })
  const preview={day,previous,due:d.mode==='EXTEND'?d.due:null,
    remaining:issue.assets.length-(d.mode==='RETURN'?selected.length:0),items:changes.map(c=>c.item)}
  const digest=sha([d,preview,changes.map(c=>[c.source.id,c.source.asset.version,c.restoreId])])
  return {at,changes,preview:{...preview,digest} satisfies LoanPreview}
}
async function body(event:H3Event){
  if(getHeader(event,'x-oito-loan')!=='1')reject('Неверный запрос.',403)
  return readBody(event)
}
export async function previewLoan(event:H3Event){
  await editor(event)
  const parsed=actionSchema.safeParse(await body(event))
  if(!parsed.success)return reject('Проверьте выбранные позиции, дату и основание.',400)
  return prisma.$transaction(async tx=>(await plan(tx,parsed.data,false)).preview,
    {isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead})
}
export async function postLoan(event:H3Event){
  const actor=await editor(event)
  const parsed=confirmSchema.safeParse(await body(event))
  if(!parsed.success)return reject('Сначала проверьте операцию.',400)
  const {draft:d,digest}=parsed.data
  const requestHash=sha(parsed.data)
  const audit={event,category:'DATA',result:'SUCCESS',actorUserId:actor.userId,actorLogin:actor.login,resourceKey:resource} as const
  try{
    return await prisma.$transaction(async tx=>{
      await lock(tx)
      const prior=await tx.ointoLoanAction.findUnique({where:{requestKey:d.requestKey}})
      if(prior){
        if(prior.actorId!==actor.userId||prior.requestHash!==requestHash)return reject('Ключ операции уже использован. Сверьте историю.')
        return {id:prior.id,issueId:d.issueId,repeated:true}
      }
      const {at,changes,preview}=await plan(tx,d,true)
      if(digest!==preview.digest)stale()
      const header={issueId:d.issueId,postedAt:at,actorId:actor.userId,previousDueDate:new Date(preview.previous),
        newDueDate:preview.due?new Date(preview.due):null,reason:d.reason||null}
      const record=await tx.ointoLoanAction.create({data:{...header,requestKey:d.requestKey,requestHash}})
      if(d.mode==='RETURN'){
        for(const {source:s,restoreId} of changes){
          const {assetId,molId,departmentId,orgDepartmentId,locationId,territoryId,statusId}=s
          const closed=await tx.ointoAssetAssignment.updateMany({where:{id:s.id,endedAt:null},data:{endedAt:at}})
          const changed=await tx.ointoAsset.updateMany({where:{id:assetId,version:s.asset.version},data:{version:{increment:1}}})
          if(closed.count!==1||changed.count!==1)stale()
          const next=await tx.ointoAssetAssignment.create({data:{assetId,startedAt:at,holderId:restoreId,
            molId,departmentId,orgDepartmentId,locationId,territoryId,statusId}})
          await tx.ointoReturnedAsset.create({data:{issueId:d.issueId,assetId,actionId:record.id,sourceId:s.id,targetId:next.id}})
          const released=await tx.ointoOpenLoan.deleteMany({where:{issueId:d.issueId,assetId}})
          if(released.count!==1)stale()
          await writeAuditEvent({...audit,db:tx,action:'UPDATE',entityType:'OintoAsset',entityId:assetId,
            note:'ОИТО · Возврат № '+record.id+' по выдаче № '+d.issueId,changes:computeAuditDelta(
              {holderId:s.holderId,assignmentId:s.id},{holderId:restoreId,assignmentId:next.id})})
        }
      }
      const fields={...header,positions:changes.length,remaining:preview.remaining}
      await writeAuditEvent({...audit,db:tx,action:'CREATE',entityType:'OintoLoanAction',entityId:record.id,
        note:'ОИТО · '+(preview.due?'Продление':'Возврат')+' по выдаче № '+d.issueId,
        changes:buildCreateAuditDelta(fields,Object.keys(fields))})
      return {id:record.id,issueId:d.issueId,repeated:false}
    },{timeout:30000,maxWait:5000})
  }catch(e){
    if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2003','P2004','P2034'].includes(e.code))return stale()
    throw e
  }
}

// The personal inbox derives reminders from active loans. No mail, scheduled task or read-state writes.
export async function loanNotices(event:H3Event):Promise<LoanNotice[]>{
  setHeader(event,'Cache-Control','private, no-store')
  if(event.context.externalSessionRevoked)return []
  const {user}=await getAccessActor(event)
  if(user.authType!=='DOMAIN')return []
  const today=moscowDay()
  const docs=await prisma.ointoIssue.findMany({
    where:{recipientId:user.id,recipient:{deletedAt:null},...journalFilter('remind',today)},
    select:{id:true,dueDate:true,loanActions:{where:{newDueDate:{not:null}},orderBy:{id:'desc'},take:1,select:{newDueDate:true}},
      assets:{where:{loan:{isNot:null}},orderBy:{assetId:'asc'},select:{equipmentCode:true,itemName:true}}}
  })
  if(!docs.length)return []
  const setting=await prisma.userPreference.findUnique({where:{userId:user.id},select:{data:true}})
  if(!normalizePreferences(setting?.data).notifications.oitoLoanBell)return []
  try{
    await requirePermission(event,'ointo.section','VIEW',{auditDenial:false})
    await requirePermission(event,resource,'VIEW',{auditDenial:false})
  }catch(e:any){if(e?.statusCode===403)return [];throw e}
  return docs.map(x=>({issueId:x.id,today,due:iso(currentDue(x)!),count:x.assets.length,
    examples:x.assets.slice(0,3).map(a=>a.equipmentCode+' · '+a.itemName)}))
    .sort((a,b)=>a.due.localeCompare(b.due)||a.issueId-b.issueId)
}
