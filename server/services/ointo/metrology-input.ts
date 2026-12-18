import type { MetroInput } from '../../../shared/ointo-metrology'
import { tripDay } from '../../../shared/utils/diagnostic-trips'
import { RegistryInputError, registryId } from './registry-input'

const fields=['scheduleId','version','typeId','intervalMonths','performedDate','nextDueDate','validUntil',
  'referenceNumber','result','organization','note','supersedesId','correctionReason']
function fail(message:string):never {throw new RegistryInputError(message)}
function value(v:unknown,max:number) {
  if(v===null)return null
  if(typeof v!=='string'||v.length>max||v.includes('\0'))fail('Проверьте длину и содержание полей.')
  return v.trim()||null
}
const optionalId=(n:unknown)=>n===null?null:registryId(n)
export function metroInput(raw:unknown,today:string):MetroInput {
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length!==fields.length ||
    fields.some(k=>!Object.prototype.hasOwnProperty.call(raw,k)))fail('Проверьте состав полей обслуживания.')
  const r=raw as Record<string,unknown>
  const scheduleId=optionalId(r.scheduleId), version=optionalId(r.version), typeId=registryId(r.typeId)
  const supersedesId=optionalId(r.supersedesId), correctionReason=value(r.correctionReason,1000)
  const intervalMonths=optionalId(r.intervalMonths)
  if(!!scheduleId!==!!version || (!!supersedesId && !scheduleId) || !!supersedesId!==!!correctionReason)
    fail('Для исправления выберите исходную запись и укажите причину.')
  if(!scheduleId && !intervalMonths)fail('Укажите периодичность в месяцах.')
  const {performedDate,nextDueDate,validUntil}=r
  if(!tripDay(performedDate)||performedDate>today)fail('Дата проведения должна быть не позднее сегодняшнего дня.')
  if(nextDueDate!==null && (!tripDay(nextDueDate)||nextDueDate<=performedDate))fail('Следующий срок должен быть позже даты проведения.')
  if(validUntil!==null && (!tripDay(validUntil)||validUntil<performedDate))fail('Срок действия не может закончиться до проведения.')
  return {scheduleId,version,typeId,intervalMonths,supersedesId,correctionReason,performedDate,nextDueDate,validUntil,
    referenceNumber:value(r.referenceNumber,512),result:value(r.result,512),organization:value(r.organization,512),note:value(r.note,10000)}
}
