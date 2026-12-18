export type Due = { due: string | null; suspended: boolean; type: string }
export type MetroType = {id:number; name:string; isActive:boolean}
export type MetroRecord = {
  id:number; performedDate:string; nextDueDate:string|null; validUntil:string|null
  organization:string|null; result:string|null; referenceNumber:string|null; note:string|null
  correctionReason:string|null; supersedesId:number|null; correctedById:number|null
  author:string; imported:boolean; createdAt:string; attachmentIds:number[]
}
export type Period = {
  id:number; typeId:number; name:string; version:number; intervalMonths:number|null
  effectiveFrom:string; effectiveTo:string|null; isSuspended:boolean; suspensionReason:string|null
  initialDueDate:string|null; records:MetroRecord[]
}
export type MetroData = {certificates?:{id:number;originalName:string}[];today:string; periods:Period[]; types:MetroType[]}
export type MetroInput = {
  scheduleId:number|null; version:number|null; typeId:number; intervalMonths:number|null
  performedDate:string; nextDueDate:string|null; validUntil:string|null; referenceNumber:string|null
  result:string|null; organization:string|null; note:string|null; supersedesId:number|null; correctionReason:string|null
}

export function moscowDay(at = new Date()) {
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).format(at)
}
export function currentPeriod(p:Pick<Period,'effectiveFrom'|'effectiveTo'>,day:string){
  return p.effectiveFrom<=day && (!p.effectiveTo || day<p.effectiveTo)
}
// Both views use the same order. The latest event can deliberately have no next date.
export function periodDue(p:Period):Due {
  const last=p.records.find(r=>!r.correctedById)
  return {type:p.name,suspended:p.isSuspended,due:p.isSuspended?null:last?last.nextDueDate:p.initialDueDate}
}
export function nearest(list:Due[]) {
  return [...list].sort((a,b)=>Number(a.suspended)-Number(b.suspended) ||
    (a.due||'9999').localeCompare(b.due||'9999') || a.type.localeCompare(b.type,'ru'))[0]??null
}
function daysText(n:number) {
  const mod=n%100, last=n%10
  return n+' '+(mod>=11&&mod<=14?'дней':last===1?'день':last>=2&&last<=4?'дня':'дней')
}
export function deadline(d:Due|null|undefined,day:string){
  if(!d)return {tone:'none',label:'Нет данных'}
  if(d.suspended)return {tone:'pause',label:'Приостановлено'}
  if(!d.due)return {tone:'none',label:'Срок не указан'}
  const days=(Date.parse(d.due)-Date.parse(day))/86400000
  return {tone:days<0?'late':days<=30?'soon':days<=60?'near':'good',
    label: days<0?'Просрочено на '+daysText(-days):days===0?'Сегодня': 'До срока '+daysText(days)}
}
