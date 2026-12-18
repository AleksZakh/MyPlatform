import {randomUUID} from 'node:crypto'
import {createError, setHeader, type H3Event} from 'h3'
import {prisma} from '../../utils/prisma'
import {oitoChannels} from '../../../shared/utils/ointo-notification-preference'
import {withSpaceMail} from '../../utils/space-mail'
import {createSpaceSmtpTransport} from '../../utils/smtp-transport'
import {requirePermission,getAccessActor} from '../access-control.service'
import {withAccessSubject} from '../access-subject'
import {moscowDay} from '../../../shared/ointo-metrology'
import type {PersonalNotice,ReminderPreview,NoticeItem} from '../../../shared/ointo-reminders'
import {policy,group,plus,inScope,running,summary,stillValid,type Policy} from './reminder-policy'
import {schedulesForDay} from './schedules'

type Key={id:number;due:string}
const date=(day:string)=>new Date(day+'T00:00:00Z')
const digests=prisma.ointoMetrologyDigest
const keys=(v:unknown):Key[]=>Array.isArray(v)?v.filter(x=>Number.isSafeInteger(x?.id)&&typeof x?.due==='string'):[]
const urlPath='/departments/ointo?module=metrology'
function mailConfig(){
  const cfg=useRuntimeConfig()
  try{
    const site=new URL(String(cfg.siteUrl))
    if(site.protocol!=='https:'||site.username||site.password||!cfg.smtp?.host||!cfg.smtp?.from)return null
    return {site,smtp:cfg.smtp}
  }catch{return null}
}
export function privateRequest(event:H3Event){
  setHeader(event,'Cache-Control','private, no-store')
  if(event.context.externalSessionRevoked)throw createError({statusCode:401})
}
async function view(event:H3Event){
  const p=await requirePermission(event,'ointo.section','VIEW',{auditDenial:false})
  await requirePermission(event,'ointo.registry','VIEW',{auditDenial:false})
  return p
}
async function preferences(uid:number){
  const row=await prisma.userPreference.findUnique({where:{userId:uid},select:{data:true}})
  return oitoChannels(row?.data)
}
async function check(event:H3Event,uid:number,p:Policy){
  const user=await prisma.user.findUnique({where:{id:uid},select:{id:true,status:true,authType:true,deletedAt:true,login:true,email:true,fullName:true}})
  const name=user?.fullName||user?.login||'№ '+uid
  const blocked=(status:string)=>({name,status,mail:'',email:null,bell:false})
  if(!inScope(p,uid))return blocked('OUTSIDE')
  if(!user||user.status!=='ACTIVE'||user.deletedAt||user.authType!=='DOMAIN')return blocked('INACTIVE')
  try{
    const actor=await withAccessSubject(event,uid,view)
    if(actor.userId!==uid)return blocked('DENIED')
  }catch(e:any){return blocked(e?.statusCode===403?'DENIED':'UNVERIFIED')}
  let channels
  try{channels=await preferences(uid)}catch{return blocked('UNVERIFIED')}
  const email=user.email?.trim()||''
  let mail='DISABLED'
  if(p.mail){
    if(!channels.email)mail='OPT_OUT'
    else if(!/^[^\s@,;<>:"()]+@[^\s@,;<>:"()]+\.[^\s@,;<>:"()]+$/.test(email))mail='NO_ADDRESS'
    else mail=mailConfig()?'READY':'NOT_CONFIGURED'
  }
  return {name,status:channels.bell||mail==='READY'?'PLANNED':'MUTED',mail,email,bell:channels.bell}
}

export async function preview(event:H3Event,day:string):Promise<ReminderPreview>{
  privateRequest(event)
  const actor=await view(event)
  if(!actor.isSystemAdmin)throw createError({statusCode:403})
  const p=policy()
  const plan=group(await schedulesForDay(moscowDay()),p,day)
  const logged=await digests.findMany({where:{day:date(day)},select:{recipientId:true,mailState:true}})
  const existing=new Map(logged.map(x=>[x.recipientId,x.mailState]))
  const people:ReminderPreview['people']=[]
  const pairs=Array.from(plan.groups)
  for(let i=0;i<pairs.length;i+=4){
    await Promise.all(pairs.slice(i,i+4).map(async ([uid,items])=>{
      const user=await check(event,uid,p)
      people.push({name:user.name+' · ID '+uid,count:items.length,
        status:existing.has(uid)&&user.status==='PLANNED'?'SAVED':user.status,mail:existing.get(uid)||user.mail,bell:user.bell,
        example:summary(items,day)})
    }))
  }
  people.sort((a,b)=>a.name.localeCompare(b.name,'ru'))
  return {mode:p.mode,day,offsets:p.offsets,scope:p.scope,extra:p.extra.length,hour:p.hour,mail:p.mail,smtp:!!mailConfig(),
    due:plan.due,past:plan.past,missing:plan.missing,people,excluded:people.filter(x=>['OUTSIDE','DENIED','INACTIVE','MUTED'].includes(x.status)).length,
    unverified:people.filter(x=>x.status==='UNVERIFIED'||x.mail==='UNVERIFIED').length}
}

async function current(uid:number,list:Key[],p:Policy,day:string){
  return stillValid(await schedulesForDay(day,list.map(i=>i.id)),list,uid,p)
}
export async function inbox(event:H3Event,noticeId?:string):Promise<PersonalNotice[]>{
  privateRequest(event)
  const p=policy()
  if(p.mode==='preview')return []
  const {user}=await getAccessActor(event)
  if(user.authType!=='DOMAIN'||!inScope(p,user.id))return []
  const today=moscowDay()
  // A direct link from email remains usable when the bell is disabled.
  if(noticeId!==undefined){
    if(!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(noticeId))return []
  }else if(!(await preferences(user.id)).bell)return []
  const mine=await digests.findMany({where:{recipientId:user.id,id:noticeId,day:{gte:date(plus(today,-29)),lte:date(today)}},
    orderBy:{day:'desc'},take:30})
  if(!mine.length)return []
  await view(event)
  const ids=[...new Set(mine.flatMap(d=>keys(d.items).map(k=>k.id)))]
  const rows=await schedulesForDay(today,ids)
  return mine.flatMap(d=>{
    const items=stillValid(rows,keys(d.items),user.id,p)
    return items.length?[{id:d.id,day:d.day.toISOString().slice(0,10),unread:!d.readAt,items}]:[]
  })
}
export async function markRead(event:H3Event,id:string){
  privateRequest(event)
  if(!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))throw createError({statusCode:400})
  const {userId}=await view(event)
  await digests.updateMany({where:{id,recipientId:userId,readAt:null},data:{readAt:new Date(),updatedAt:new Date()}})
  return {ok:true}
}

async function sendDigest(to:string,id:string,items:NoticeItem[],day:string){
  const cfg=mailConfig()
  if(!cfg)return 'NOT_CONFIGURED'
  const {site,smtp}=cfg
  const transport=createSpaceSmtpTransport(smtp,20000)
  const url=new URL(urlPath+'&notice='+id,site).href
  try{
    const sent=await transport.sendMail(withSpaceMail({
      from:String(smtp.from),to,messageId:'<oito-'+id+'@'+site.hostname+'>',
      subject:'Space · Метрология · Сроки обслуживания ('+items.length+')',
      text:summary(items,day)+'\n\nНастройки ОИТО — '+new URL('/profile?tab=notifications',site).href
    },{category:'ОИТО · Метрология',siteUrl:site.origin,automatic:true,action:{url,label:'Открыть сводку'}}))
    return sent.accepted?.length?'SENT':'REJECTED'
  }finally{transport.close()}
}

// One durable digest per user per Moscow day. The inbox itself is the outbox.
// Only a successful PENDING -> SENDING transition can submit an SMTP message.
export async function runReminders(event:H3Event,send=sendDigest){
  const p=policy(),now=new Date(),today=moscowDay(now)
  if(!running(p,now))return
  const day=date(today)
  await digests.updateMany({where:{mailState:'SENDING',updatedAt:{lt:new Date(now.getTime()-900000)}},data:{mailState:'UNKNOWN',updatedAt:now}})
  await digests.updateMany({where:{mailState:'PENDING',day:{lt:day}},data:{mailState:'EXPIRED',updatedAt:now}})
  const plan=group(await schedulesForDay(today),p,today)
  const exists=new Set((await digests.findMany({where:{day},select:{recipientId:true}})).map(x=>x.recipientId))
  let failures=0
  for(const [uid,list] of plan.groups){
    if(!inScope(p,uid)||exists.has(uid))continue
    try{
      const user=await check(event,uid,p)
      if(user.status==='UNVERIFIED'){failures++;continue}
      if(user.status!=='PLANNED'||moscowDay()!==today)continue
      const items=(await current(uid,list,p,today)).map(({id,due})=>({id,due}))
      if(!items.length)continue
      await digests.createMany({data:[{id:randomUUID(),day,recipientId:uid,items,mailState:p.mail?'PENDING':'DISABLED'}],skipDuplicates:true})
    }catch{failures++}
  }
  const pending=await digests.findMany({where:{day,mailState:'PENDING'},orderBy:{createdAt:'asc'}})
  for(const job of pending){
    try{
      if(moscowDay()!==today)break
      const user=await check(event,job.recipientId,p)
      if(user.status==='UNVERIFIED'||user.mail==='UNVERIFIED'){failures++;continue}
      const list=keys(job.items)
      const items=user.status==='PLANNED'?await current(job.recipientId,list,p,today):[]
      const state=items.length!==list.length||!items.length?'CANCELLED':user.mail
      const where={id:job.id,mailState:'PENDING'}
      if(state!=='READY'||!user.email){
        await digests.updateMany({where,data:{mailState:state,updatedAt:new Date()}})
        continue
      }
      const lease=await digests.updateMany({where,data:{mailState:'SENDING',updatedAt:new Date()}})
      if(!lease.count)continue
      let result='UNKNOWN'
      try{
        result=(await preferences(job.recipientId)).email ? await send(user.email,job.id,items,today) : 'OPT_OUT'
      }
      catch{failures++}
      await digests.updateMany({where:{id:job.id,mailState:'SENDING'},data:{mailState:result,updatedAt:new Date()}})
    }catch{failures++}
  }
  if(failures)console.warn('[ОИТО] Ошибки проверки или доставки напоминаний:',failures)
}
