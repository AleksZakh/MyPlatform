import { z } from 'zod';
import type { H3Event } from 'h3';
import type { UptsObjectDetails } from '../../shared/types/upts-object';
import { validWorkKind } from '../../shared/utils/upts-work-kinds';
import { uptsDay } from './upts-input';
import { uptsActor } from './upts-access';
import { uptsPeople } from './upts-people';
import { fail } from './work/service';
const text = z.string().trim().max(500);
const person = z.number().int().positive().max(2147483647).nullable().optional();
export const objectDetailsSchema = z.object({
  oksKind:z.enum(['AREA','LINEAR','UNKNOWN']).optional(),
  sourceLength:z.string().trim().max(30).refine(v=>!v || /^\d+(?:[.,]\d+)?$/.test(v),'Протяжённость должна быть неотрицательным числом.').optional(),
  stages:z.array(z.object({number:z.number().int().positive().max(2147483647),workKindKey:z.string().max(40).nullable().optional(),startDate:uptsDay,endDate:uptsDay}).strict()).refine(rows=>new Set(rows.map(r=>r.number)).size===rows.length,'Номера этапов не должны повторяться.').optional(),
  basisContractNumber: z.string().trim().max(250).optional(),
  basisContractDate: uptsDay.optional(),
  requestNumber:z.string().trim().max(100).optional(),
  landCategory:text.optional(),
  workStartDate: uptsDay.optional(),
  stageCount: z.number().int().positive().max(2147483647).nullable().optional(),
  road: text.optional(), address:text.optional(), stage: text.optional(),
  rightHolders: z.array(text.min(1)).max(30).optional(),
  region: text.optional(), dealType: text.optional(),
  sourceCadastralNumber: z.string().trim().max(100).optional(),
  sourceArea: z.string().trim().max(30).refine(v=>!v || /^\d+(?:[.,]\d+)?$/.test(v),'Площадь должна быть неотрицательным числом.').optional(),
  rightKind: text.optional(), permittedUses: z.array(text.min(1)).max(30).optional(),
  accountingType: text.optional(),
  kuvdEntries: z.array(z.object({number:z.string().trim().max(100),date:uptsDay}).strict()).max(30).optional(),
  curatorId: person, engineerId: person,
  workKindKey: z.string().max(40).nullable().optional(),
  workKindKeys:z.array(z.string().min(1).max(40)).max(18).refine(keys=>new Set(keys).size===keys.length).optional(),
  otherDescription: z.string().trim().max(2000).optional(),
}).strict();
export function checkObjectKind(type:string|null, details?:UptsObjectDetails){
  if(details?.stages?.some(s=>!validWorkKind(type,s.workKindKey)))fail(400,'Вид работ этапа не соответствует типу объекта.');
  if(!validWorkKind(type,details?.workKindKey) || details?.workKindKeys?.some(key=>!validWorkKind(type,key))) fail(400,'Вид работ не соответствует типу объекта.');
}
export function checkObjectSchedule(details:UptsObjectDetails|undefined, dueDate:string|null){
  for(const s of details?.stages || []){
    if(s.number>(details?.stageCount ?? 1))fail(400,'Номер этапа превышает количество этапов.');
    if(s.startDate && s.endDate && s.startDate>s.endDate)fail(400,`Этап ${s.number}: окончание раньше начала.`);
  }
  if(details?.workStartDate && dueDate && details.workStartDate>dueDate)
    fail(400,'Дата окончания работ не может быть раньше даты начала.');
}
// Roles in the card are business responsibilities. Access remains controlled by the object's team.
// Unchanged references are retained if a member later leaves UPTS; new assignments require current membership.
export async function checkObjectPeople(event:H3Event, next?:UptsObjectDetails, old?:UptsObjectDetails){
  const actor=await uptsActor(event);
  const ids = (['curatorId','engineerId'] as const).map(k=>k==='curatorId'&&next?.[k]===actor.id?null:next?.[k]!==old?.[k]?next?.[k]:null).filter((id):id is number=>!!id);
  if(!ids.length)return;
  const staff=new Set((await uptsPeople(event)).map(p=>p.id));
  if(ids.some(id=>!staff.has(id)))fail(400,'Выберите активных сотрудников УПТС для ролей объекта.');
}
