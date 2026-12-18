import {test} from 'node:test'
import assert from 'node:assert/strict'
import type {ScheduleRow} from '../shared/ointo-schedule'
import {group,inScope,notice,plus,policy,recipients,running,stillValid,summary} from '../server/services/ointo/reminder-policy'
const day='2026-12-18'
const row:ScheduleRow={
  id:1,assetId:1,name:'Измеритель',equipmentCode:'A',inventoryNumber:'0001',serialNumber:null,
  department:null,territory:null,mol:null,molId:2,holderId:3,type:'Поверка',typeId:1,
  intervalMonths:12,performed:null,due:day,reference:null,suspended:false,linked:0
}
test('По умолчанию только проверка. Пилот включается явно и ограничен получателями',()=>{
  const p=policy({})
  assert.equal(p.mode,'preview')
  assert.equal(p.mail,false)
  assert.equal(running(p,new Date('2026-12-18T12:00:00Z')),false)
  assert.throws(()=>policy({OITO_REMINDER_MODE:'pilot'}))
  assert.throws(()=>policy({OITO_REMINDER_MODE:'active'}))
  assert.throws(()=>policy({OITO_REMINDER_SCOPE:'team'}))
  assert.throws(()=>policy({OITO_REMINDER_DAYS:'-1,0'}))
  const pilot=policy({OITO_REMINDER_MODE:'pilot',OITO_REMINDER_PILOT:'2,5'})
  assert.equal(inScope(pilot,2),true)
  assert.equal(inScope(pilot,3),false)
  assert.equal(recipients(row,pilot).has(5),false)
  assert.equal(running(pilot,new Date('2026-12-18T05:59:59Z')),false)
  assert.equal(running(pilot,new Date('2026-12-18T06:00:00Z')),true)
})
test('Только точные сроки, включая выходные, смену года и високосный день',()=>{
  const rows=[0,1,7,14,30,-1,8,31].map((n,i)=>({...row,id:i+1,due:plus(day,n)}))
  const plan=group([...rows,{...row,due:null},{...row,suspended:true},{...row,molId:null,holderId:null}],policy({}),day)
  assert.deepEqual(plan.groups.get(2)?.map(x=>x.due),['2026-12-18','2026-12-19','2026-12-25','2027-01-01','2027-01-17'])
  assert.equal(plan.missing,1)
  assert.equal(plan.past,1)
  assert.equal(plan.due,6)
  assert.equal(plus('2028-02-28',1),'2028-02-29')
})
test('Одна сводка по нескольким видам, без повтора при совмещении ролей',()=>{
  const p=policy({OITO_REMINDER_TEAM:'2,3,4'})
  const plan=group([row,{...row,id:2,type:'Аттестация',holderId:2},{...row,id:3,type:'Калибровка'}],p,day)
  assert.equal(plan.groups.size,3)
  assert.deepEqual(plan.groups.get(2)?.map(x=>x.id),[1,2,3])
  for(const [scope,id] of [['mol',2],['holder',3],['team',4]] as const){
    assert.deepEqual([...recipients(row,policy({OITO_REMINDER_SCOPE:scope,OITO_REMINDER_TEAM:scope==='team'?'4':''}))],[id])
  }
})
test('При изменении назначения, срока или приостановке старая строка скрывается',()=>{
  for(const r of [{...row,due:plus(day,1)},{...row,suspended:true},{...row,molId:4}]){
    assert.deepEqual(stillValid([r],[notice(row)],2,policy({})),[])
  }
  assert.equal(stillValid([row],[notice(row)],2,policy({})).length,1)
})
test('В письме до 30 графиков и подсказка о продолжении в портале',()=>{
  const body=summary(Array(31).fill(notice(row)),day)
  assert.equal(body.split('Сегодня').length-1,30)
  assert.match(body,/Остальные графики/)
  assert.match(body,/0001/)
})
