import type {LoanHistory} from './ointo-returns'
import { z } from 'zod'
import { tripDay } from './utils/diagnostic-trips'

const id = z.number().int().positive().max(2147483647)
const common = {
  requestKey: z.string().uuid().transform(s => s.toLowerCase()),
  recipientId: id,
  note: z.string().trim().max(1000).regex(/^[^\x00-\x08\x0B\x0C\x0E-\x1F\x7F]*$/u)
}
export const issueSchema = z.discriminatedUnion('mode', [
  z.object({
    ...common, mode: z.literal('LOAN'),
    dueDate: z.string().refine(tripDay),
    assetIds: z.array(id).min(1).max(50).refine(ids => new Set(ids).size === ids.length)
  }).strict(),
  z.object({
    ...common, mode: z.literal('CONSUME'), locationId: id, catalogItemId: id, lotId: id.nullable(),
    quantity: z.string().trim().transform(s=>s.replace(',','.')).pipe(z.string().regex(/^\d{1,14}(?:\.\d{1,6})?$/).refine(s => /[1-9]/.test(s)))
  }).strict()
])
export type IssueInput = z.infer<typeof issueSchema>
export const postSchema = z.object({ draft:issueSchema, digest:z.string().regex(/^[a-f0-9]{64}$/) }).strict()

export type AvailableAsset = {
  id:number; name:string; code:string; inventory:string|null; serial:string|null
  holder:string; location:string; mol:string
}
export type AssetLine = AvailableAsset & { rootId:number;onLoan?:boolean }
export type LotChoice = {id:number; number:string; name:string; day:string; balance:string; unit:string}
export type LotLine = LotChoice & {quantity:string}
export type IssuePreview = {
  digest:string; recipient:string; day:string; dueDate:string|null; location:string
  assets:AssetLine[]; lots:LotLine[]
}
export type IssueRow = Omit<IssuePreview,'digest'> & {
  id:number; actor:string; note:string; manual:boolean; active:boolean; at:string
  initialDue:string|null;revision:number;outstanding:number;history:LoanHistory[]
}
export type IssuePage = {counts:Record<'active'|'today'|'soon'|'overdue',number>;rows:IssueRow[]; total:number; page:number; pages:number; today:string}
export function dueLabel(due:string|null, active:boolean, today:string) {
  if(!due) return 'В расход'
  if(!active) return 'Возвращено'
  if(due<today) return 'Просрочено'
  return due===today?'Вернуть сегодня':'На руках'
}
