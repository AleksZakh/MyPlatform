import { deadline } from './ointo-metrology'

export type ScheduleRow = {
  id:number; assetId:number; name:string; equipmentCode:string; serialNumber:string|null
  inventoryNumber:string|null; department:string|null; territory:string|null; mol:string|null
  holderId?:number|null; molId:number|null; type:string; typeId:number; intervalMonths:number|null
  performed:string|null; due:string|null; reference:string|null; suspended:boolean; linked:number
}
export type ScheduleData={today:string; rows:ScheduleRow[]}
export const bands = [
  ['all','Все графики','list'],['late','Просрочено','circle-alert'],['soon','В ближайшие 30 дней','clock-3'],
  ['near','Через 31–60 дней','calendar-days'],['good','Более 60 дней','circle-check'],
  ['none','Без срока','calendar-question'],['pause','Приостановлено','pause']
] as const
export type Band=typeof bands[number][0]
export type Field='typeId'|'department'|'territory'|'molId'
export type Filters=Record<Field,string>&{q:string;from:string;to:string;band:Band;descending:boolean}
export const blankFilters=():Filters=>({q:'',typeId:'',department:'',territory:'',molId:'',from:'',to:'',band:'all',descending:false})
export const normalize=(v:string)=>v.toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/[‐‑–—]/g,'-').trim()
export function prepare(data:ScheduleData){
  return data.rows.map(r=>({...r,status:deadline(r,data.today),text:normalize([r.name,r.equipmentCode,r.inventoryNumber,r.serialNumber,r.reference,r.mol].join(' '))}))
}
export type Entry=ReturnType<typeof prepare>[number]
export const keyOf=(r:ScheduleRow,f:Field)=>String(r[f]??'')
export function options(rows:Entry[],field:Field){
  const choices=new Map<string,string>()
  for(const r of rows){
    const value=keyOf(r,field)
    const label=field==='molId'?r.mol:field==='typeId'?r.type:r[field]
    choices.set(value||'~',label||'Не указано')
  }
  const dup=new Set<string>(),seen=new Set<string>()
  for(const name of choices.values()){if(seen.has(name))dup.add(name);seen.add(name)}
  return Array.from(choices,([value,name])=>({value,name:dup.has(name)?name+' · № '+value:name})).sort((a,b)=>a.name.localeCompare(b.name,'ru'))
}
export function filterSchedules(entries:Entry[],filters:Filters){
  const tokens=normalize(filters.q).split(/\s+/).filter(Boolean)
  const counts:Record<Band,number>={all:0,late:0,soon:0,near:0,good:0,pause:0,none:0}
  const fields:Field[]=['typeId','department','territory','molId']
  const rows=entries.filter(r=>{
    if(fields.some(k=>filters[k]&&filters[k]!== (keyOf(r,k)||'~')))return false
    if(tokens.some(q=>!r.text.includes(q)))return false
    if((filters.from||filters.to)&&(!r.due||r.suspended||r.due<filters.from||(filters.to&&r.due>filters.to)))return false
    const band=r.status.tone as Band
    counts[band]++;counts.all++
    return filters.band==='all'||filters.band===band
  })
  rows.sort((a,b)=>Number(!a.due)-Number(!b.due) ||
    (a.due||'').localeCompare(b.due||'')*(filters.descending?-1:1)||a.id-b.id)
  return {rows,counts}
}
