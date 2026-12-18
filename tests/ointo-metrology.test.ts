import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deadline, moscowDay, nearest, currentPeriod, periodDue, type Due, type Period } from '../shared/ointo-metrology'
import { metroInput } from '../server/services/ointo/metrology-input'
const day='2026-01-01'
const due=(date:string|null,suspended=false):Due=>({due:date,suspended,type:'Поверка'})
test('Москва и полночь',()=>{
  assert.equal(moscowDay(new Date('2025-12-31T20:59:59Z')),'2025-12-31')
  assert.equal(moscowDay(new Date('2025-12-31T21:00:00Z')),day)
})
test('До срока 0, 30, 31, 60, 61 день и просрочка',()=>{
  for(const [date,tone] of [['2025-12-31','late'],[day,'soon'],['2026-01-31','soon'],['2026-02-01','near'],['2026-03-02','near'],['2026-03-03','good']] as const)
    assert.equal(deadline(due(date),day).tone,tone)
  assert.equal(deadline(due(day),day).label,'Сегодня')
  assert.equal(deadline(due('2025-12-31'),day).label,'Просрочено на 1 день')
  assert.equal(deadline(due('2026-01-12'),day).label,'До срока 11 дней')
})
test('Приостановка, отсутствие сведений и ближайший действующий график',()=>{
  assert.equal(deadline(null,day).label,'Нет данных')
  assert.equal(deadline(due(null),day).label,'Срок не указан')
  assert.equal(deadline(due(day,true),day).tone,'pause')
  assert.equal(nearest([]),null)
  assert.deepEqual(nearest([due(null),due('2025-01-01',true),due('2027-01-01'),due(day)]),due(day))
})
test('Дата окончания периода исключается',()=>{
  const p={effectiveFrom:day,effectiveTo:'2026-02-01'}
  assert.equal(currentPeriod(p,day),true)
  assert.equal(currentPeriod(p,p.effectiveTo),false)
  assert.equal(currentPeriod(p,'2025-12-31'),false)
})
test('Исправление без следующего срока не возвращает старую дату',()=>{
  const p={name:'Поверка',initialDueDate:day,isSuspended:false,records:[
    {correctedById:2,nextDueDate:'2026-02-01'},{correctedById:null,nextDueDate:null}
  ]} as Period
  assert.equal(periodDue(p).due,null)
  assert.equal(periodDue({...p,records:[]}).due,day)
})
const input={typeId:1,scheduleId:null,version:null,intervalMonths:12,performedDate:day,
  validUntil:null,nextDueDate:null,organization:null,result:null,note:null,referenceNumber:' 001 ',
  supersedesId:null,correctionReason:null}
test('Строгий состав запроса и проверка дат',()=>{
  assert.equal(metroInput(input,day).referenceNumber,'001')
  assert.equal(metroInput(input,day).nextDueDate,null)
  for(const change of [{authorUserId:1},{assetId:42},{attachmentIds:[1]},{typeId:0},{version:1},
    {performedDate:'2025-02-29'},{performedDate:'2026-01-02'},{nextDueDate:day},{validUntil:'2025-01-01'},
    {intervalMonths:null},{intervalMonths:0},{intervalMonths:1.1},{intervalMonths:2147483648}])
    assert.throws(()=>metroInput({...input,...change},day))
})
test('Исправление требует исходной записи, графика, версии и причины',()=>{
  const amended={...input,scheduleId:1,version:2,supersedesId:3,correctionReason:' Ошибка '}
  assert.equal(metroInput(amended,day).correctionReason,'Ошибка')
  for(const change of [{version:null},{supersedesId:null},{scheduleId:null},{correctionReason:'  '}])
    assert.throws(()=>metroInput({...amended,...change},day))
})
