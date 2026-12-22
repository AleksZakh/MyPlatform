import {z} from 'zod'
import {tripDay} from './utils/diagnostic-trips'

const id=z.number().int().positive().max(2147483647)
const common={requestKey:z.string().uuid().transform(v=>v.toLowerCase()),issueId:id,
  revision:z.number().int().min(0).max(2147483647)}
const reason=z.string().trim().max(1000).regex(/^[^\x00-\x08\x0B\x0C\x0E-\x1F\x7F]*$/u)
export const actionSchema=z.discriminatedUnion('mode',[
  z.object({...common,mode:z.literal('RETURN'),reason,
    roots:z.array(id).min(1).max(50).refine(a=>new Set(a).size===a.length)}).strict(),
  z.object({...common,mode:z.literal('EXTEND'),reason:reason.min(1),due:z.string().refine(tripDay)}).strict()
])
export type LoanDraft=z.infer<typeof actionSchema>
export const confirmSchema=z.object({draft:actionSchema,digest:z.string().regex(/^[a-f0-9]{64}$/)}).strict()
export type LoanPreview={
  digest:string;day:string;previous:string;due:string|null;remaining:number
  items:{id:number;root:number;name:string;code:string;restore:string;inactive:boolean}[]
}
export type LoanHistory={
  id:number;at:string;actor:string;previous:string;due:string|null;reason:string
  items:{id:number;holder:string}[]
}
export type LoanNotice={issueId:number;due:string;today:string;count:number;examples:string[]}
export function extensionAllowed(previous:string,next:string,today:string){
  return tripDay(next)&&next>previous&&next>=today
}
export function addDays(day:string,count:number){
  const d=new Date(day+'T00:00:00Z')
  d.setUTCDate(d.getUTCDate()+count)
  return d.toISOString().slice(0,10)
}
export function dueHint(due:string,today:string){
  const n=(Date.parse(due)-Date.parse(today))/86400000
  if(n<0)return 'Просрочено на '+(-n)+' дн.'
  return n===0?'Вернуть сегодня':n===1?'Вернуть завтра':'До возврата '+n+' дн.'
}
