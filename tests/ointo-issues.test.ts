import assert from 'node:assert/strict'
import test from 'node:test'
import {issueSchema,postSchema,dueLabel} from '../shared/ointo-issues'
import {allocate,expandRoots} from '../server/services/ointo/issue-plan'

const common={requestKey:'586caef2-b7a1-49d0-a9d3-c9be63da51fa',note:'',recipientId:7}
const loan={...common,mode:'LOAN',dueDate:'2028-02-29',assetIds:[1,2]}
const consume={...common,mode:'CONSUME',locationId:5,catalogItemId:1,lotId:null,quantity:'0,125'}
const stock=[{id:5,day:'2026-12-01',number:'A',balance:'0.1',name:'Кабель',unit:'м'},
  {id:2,day:'2026-12-02',number:'B',balance:'0.25',name:'Кабель',unit:'м'}]
test('Выдача требует получателя, реальные даты и уникальные позиции',()=>{
  assert.ok(issueSchema.safeParse(loan).success)
  for(const bad of [{recipientId:null},{recipientId:0},{dueDate:'2026-02-29'},{dueDate:''},{assetIds:[1,1]},
    {assetIds:[]},{assetIds:Array.from({length:51},(_,i)=>i+1)},{actorId:1},{issuedAt:'2026-01-01'},{molId:1}])
    assert.equal(issueSchema.safeParse({...loan,...bad}).success,false)
})
test('Расход и временная выдача разделены, ключ проверки обязателен',()=>{
  assert.equal(issueSchema.safeParse({...loan,...consume}).success,false)
  assert.deepEqual(issueSchema.parse(consume),{...consume,quantity:'0.125'})
  for(const quantity of ['-1','0','0,000000','1e2','0.0000001','1,2,3',1])assert.equal(issueSchema.safeParse({...consume,quantity}).success,false)
  assert.ok(postSchema.safeParse({draft:loan,digest:'a'.repeat(64)}).success)
  assert.equal(postSchema.safeParse({draft:loan}).success,false)
})
test('Все уровни комплекса выдаются вместе, отдельный компонент исключён',()=>{
  const edges=[{parentId:3,childId:4},{parentId:4,childId:7}]
  assert.deepEqual(expandRoots([3,9],edges),[{id:3,rootId:3},{id:4,rootId:3},{id:7,rootId:3},{id:9,rootId:9}])
  assert.throws(()=>expandRoots([4],edges))
  assert.throws(()=>expandRoots([3,4],edges))
  assert.throws(()=>expandRoots([3],[...edges,{parentId:7,childId:3}]))
  assert.throws(()=>expandRoots([3],[...edges,{parentId:1,childId:4}]))
})
test('FIFO распределяет количество без погрешности округления',()=>{
  assert.deepEqual(allocate(stock,'0.30',null,2).map(l=>[l.id,l.quantity]),[[5,'0.1'],[2,'0.2']])
  assert.deepEqual(allocate(stock,'0.35',null,2).map(l=>l.quantity),['0.1','0.25'])
  assert.throws(()=>allocate(stock,'0.351',null,2))
  assert.throws(()=>allocate(stock,'0.36',null,2))
})
test('Ручной выбор не расходует другие партии при нехватке',()=>{
  assert.deepEqual(allocate(stock,'0.22',2,2).map(l=>[l.id,l.quantity]),[[2,'0.22']])
  assert.throws(()=>allocate(stock,'0.22',5,2))
  assert.throws(()=>allocate(stock,'0.01',8,2))
})
test('Срок возврата включителен, расход не попадает в просрочку',()=>{
  const day='2026-12-22'
  assert.equal(dueLabel('2026-12-21',true,day),'Просрочено')
  assert.equal(dueLabel(day,true,day),'Вернуть сегодня')
  assert.equal(dueLabel('2026-12-23',true,day),'На руках')
  assert.equal(dueLabel('2026-12-21',false,day),'Возвращено')
  assert.equal(dueLabel(null,false,day),'В расход')
})
