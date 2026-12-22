import {test} from 'node:test'
import assert from 'node:assert/strict'
import {actionSchema,confirmSchema,extensionAllowed,addDays,dueHint} from '../shared/ointo-returns'
import {currentDue,journalFilter} from '../server/services/ointo/loan-status'
import {normalizePreferences,mergePreferencesPatch,preferencesPatchSchema} from '../shared/utils/user-preferences'
const common={issueId:12,revision:0,requestKey:'56ea2a33-4896-43e2-b89e-5dc650d73039',reason:''}
const receipt={...common,mode:'RETURN',roots:[2,3]}
const ext={...common,mode:'EXTEND',reason:'Работы продлены',due:'2028-02-29'}
test('Возврат только по уникальным позициям одной выдачи. Владельцев определяет сервер',()=>{
  assert.ok(actionSchema.safeParse(receipt).success)
  for(const invalid of [{roots:[]},{roots:[2,2]},{roots:[0]},{roots:[1.2]},{holderId:1},{actorId:1},{returnedAt:'2026-12-24'},{revision:-1},{requestKey:''},{issueId:0}])
    assert.equal(actionSchema.safeParse({...receipt,...invalid}).success,false)
})
test('Продление всего действующего остатка требует основания и календарной даты',()=>{
  assert.ok(actionSchema.safeParse(ext).success)
  for(const invalid of [{reason:'  '},{reason:'x'.repeat(1001)},{due:'2027-02-29'},{roots:[2]},{mode:'VOID'}])
    assert.equal(actionSchema.safeParse({...ext,...invalid}).success,false)
})
test('Подтверждение требует результат проверки и исключает подмену состава',()=>{
  assert.ok(confirmSchema.safeParse({draft:receipt,digest:'f'.repeat(64)}).success)
  assert.equal(confirmSchema.safeParse({draft:receipt}).success,false)
  assert.equal(confirmSchema.safeParse({draft:receipt,digest:'e'.repeat(64),assetIds:[6]}).success,false)
})
test('Срок нельзя сократить или оставить в прошлом. Просроченный можно продлить на сегодня',()=>{
  assert.ok(extensionAllowed('2026-01-01','2026-01-03','2026-01-03'))
  assert.equal(extensionAllowed('2026-01-01','2026-01-02','2026-01-03'),false)
  for(const date of ['2026-01-05','2026-01-04'])assert.equal(extensionAllowed('2026-01-05',date,'2026-01-03'),false)
})
test('Частичная сдача не отменяет предыдущее продление',()=>{
  const original=new Date('2026-12-24'), latest=new Date('2027-01-07')
  assert.equal(currentDue({dueDate:original,loanActions:[]}),original)
  assert.equal(currentDue({dueDate:original,loanActions:[{newDueDate:null},{newDueDate:latest},{newDueDate:original}]}),latest)
  assert.equal(currentDue({dueDate:null,loanActions:[]}),null)
})
test('Даты на границе года и високосного февраля. Сегодня считается отдельно',()=>{
  assert.equal(addDays('2026-12-29',7),'2027-01-05')
  assert.equal(addDays('2028-02-28',1),'2028-02-29')
  assert.equal(dueHint('2028-02-29','2028-03-01'),'Просрочено на 1 дн.')
  assert.equal(dueHint('2028-02-29','2028-02-29'),'Вернуть сегодня')
  assert.equal(dueHint('2028-03-01','2028-02-29'),'Вернуть завтра')
  assert.notDeepEqual(journalFilter('today','2026-12-22'),journalFilter('soon','2026-12-22'))
})
test('Личные напоминания о возврате включены по умолчанию, настройка не зависит от метрологии',()=>{
  assert.equal(normalizePreferences(null).notifications.oitoLoanBell,true)
  const off=normalizePreferences({display:{theme:'unknown'},notifications:{oitoLoanBell:false}})
  const next=mergePreferencesPatch(off,preferencesPatchSchema.parse({notifications:{oitoBell:true}}))
  assert.equal(next.notifications.oitoLoanBell,false)
  assert.equal(next.notifications.oitoBell,true)
  assert.equal(preferencesPatchSchema.safeParse({notifications:{oitoLoanBell:'yes'}}).success,false)
})
