import {moscowDay} from '../../../shared/ointo-metrology'
import type {ScheduleRow} from '../../../shared/ointo-schedule'
import type {NoticeItem} from '../../../shared/ointo-reminders'
type Env=Record<string,string|undefined>
function numbers(input:string,lo:number,hi:number){
  if(!input.trim())return []
  const nums=input.split(',').map(v=>/^\d+$/.test(v.trim())?Number(v):NaN)
  if(nums.some(n=>!Number.isSafeInteger(n)||n<lo||n>hi))throw Error('Неверное значение настроек ОИТО')
  return Array.from(new Set(nums))
}
export function policy(env:Env=process.env){
  const mode=env.OITO_REMINDER_MODE||'preview'
  const scope=env.OITO_REMINDER_SCOPE||'both'
  const offsets=numbers(env.OITO_REMINDER_DAYS??'30,14,7,1,0',0,365).sort((a,b)=>b-a)
  const extra=numbers(env.OITO_REMINDER_TEAM||'',1,2147483647)
  const pilot=numbers(env.OITO_REMINDER_PILOT||'',1,2147483647)
  const hours=numbers(env.OITO_REMINDER_HOUR??'9',0,23)
  if((mode!=='live'&&mode!=='pilot'&&mode!=='preview')||
     !['both','mol','holder','team'].includes(scope)||!offsets.length||hours.length!==1||
     (scope==='team'&&!extra.length)||(mode==='pilot'&&!pilot.length))throw Error('Проверьте OITO_REMINDER_*')
  return {mode,scope,offsets,extra,pilot,hour:hours[0]!,mail:env.OITO_REMINDER_EMAIL==='true'} as const
}
export type Policy=ReturnType<typeof policy>
export function inScope(p:Policy,id:number){return p.mode!=='pilot'||p.pilot.includes(id)}
export function running(p:Policy,now:Date){
  const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Moscow',hour:'2-digit',hourCycle:'h23'}).format(now))
  return p.mode!=='preview'&&hour>=p.hour
}
export function plus(day:string,n:number){return new Date(Date.parse(day)+n*86400000).toISOString().slice(0,10)}
export function recipients(r:ScheduleRow,p:Policy){
  const ids=new Set(p.extra)
  if((p.scope==='both'||p.scope==='mol')&&r.molId)ids.add(r.molId)
  if((p.scope==='both'||p.scope==='holder')&&r.holderId)ids.add(r.holderId)
  return ids
}
export function notice(r:ScheduleRow):NoticeItem{
  return {id:r.id,due:r.due!,name:r.name,code:r.inventoryNumber||r.equipmentCode,type:r.type}
}
export function group(rows:ScheduleRow[],p:Policy,day=moscowDay()){
  const targets=new Set(p.offsets.map(d=>plus(day,d)))
  const groups=new Map<number,NoticeItem[]>()
  let due=0,past=0,missing=0
  for(const r of rows){
    if(!r.due||r.suspended)continue
    if(r.due<day){past++;continue}
    if(!targets.has(r.due))continue
    due++
    const ids=recipients(r,p)
    if(!ids.size)missing++
    for(const uid of ids){
      const items=groups.get(uid)??[]
      items.push(notice(r));groups.set(uid,items)
    }
  }
  for(const list of groups.values())list.sort((a,b)=>a.due.localeCompare(b.due)||a.id-b.id)
  return {due,past,missing,groups}
}
export function stillValid(rows:ScheduleRow[],items:{id:number;due:string}[],uid:number,p:Policy){
  const map=new Map(rows.map(r=>[r.id,r]))
  return items.flatMap(item=>{
    const r=map.get(item.id)
    return r&&!r.suspended&&r.due===item.due&&recipients(r,p).has(uid)?[notice(r)]:[]
  })
}
const clean=(x:string)=>x.replace(/[\r\n\t]+/g,' ').slice(0,175)
export function summary(items:NoticeItem[],day:string){
  const lines=items.slice(0,30).map(r=>[r.due===day?'Сегодня':r.due.split('-').reverse().join('.'),clean(r.type),clean(r.name),clean(r.code)].join(' · '))
  if(items.length>30)lines.push('Остальные графики доступны в Space.')
  return ['Метрология ОИТО. Напоминание на '+day.split('-').reverse().join('.')+'.',
    'Графиков обслуживания — '+items.length+'.','',...lines,'','Перед планированием работ проверьте актуальные сроки в реестре.'].join('\n')
}
