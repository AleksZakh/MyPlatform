import test from 'node:test'
import assert from 'node:assert/strict'
import { ACCESS_ACTIONS, type AccessRow, type AccessSnapshot } from '../shared/types/access-management'
import { accessScopes, liveRoles, scopeRows, scopeChanges, oitoKeys, oitoActions, oitoSummary, roleOf } from '../shared/access/live-policy'
import { assignableActions } from '../server/services/access-catalog'
import { OINTO_TITLE, OINTO_PATH } from '../shared/ointo'
import { resolveOintoDirectory, resolveItDirectory } from '../server/utils/department-manager'

const rows = ():AccessRow[] => oitoKeys.map((key,i)=>({
 id:i+1,key,name:key,type:i?'FEATURE':'SECTION',group:'ОИТО',description:null,isActive:true,
 actions:Object.fromEntries(ACCESS_ACTIONS.map(a=>[a,{directGranted:false,effectiveGranted:false}])) as AccessRow['actions']
}))
test('ОИТО — отдел, маршрут и распознавание должности',()=>{
 assert.ok(OINTO_TITLE.endsWith('(ОИТО)'))
 assert.equal(OINTO_PATH,'/departments/ointo')
 assert.deepEqual(accessScopes.filter(x=>x.key==='ointo').map(x=>x.name),['ОИТО — Отдел инженерно-технического обеспечения'])
 for(const department of [OINTO_TITLE,'Отдел инженерно-технического обеспечения','ОИ'+'нТО']){
   const u={fullName:'Иванов Иван',position:'Начальник ОИТО',department,accountDisabled:false}
   assert.equal(resolveOintoDirectory([u]).manager?.name,u.fullName)
 }
})
test('ОИТО — каталог совпадает с поддержанными действиями',()=>{
 for(const key of oitoKeys) assert.deepEqual(assignableActions({key,type:'FEATURE'}),oitoActions[key])
})
test('ОИТО — точные границы и отсутствие новых разрешений по префиксу',()=>{
 const all=rows()
 const extra=['lab.materials','upts.objects','diagnostic.contracts','ointo.future','ointo.more.access-admin'].map((key,i)=>({...all[1]!,type:'TABLE',id:20+i,key}))
 assert.deepEqual(scopeRows([...all,...extra],'ointo'),all)
 assert.deepEqual(scopeChanges(extra.slice(3),{...liveRoles[3].rights}),[])
 assert.deepEqual(scopeRows(all,'lab'),[])
})
for(const [index,count] of [[0,3],[1,7],[3,9]] as const){
 const role=liveRoles[index]
 test('ОИТО — '+role.label+', повторное применение и отзыв',()=>{
  const data=rows()
  const grants=scopeChanges(data,{...role.rights})
  assert.equal(grants.length,count)
  for(const g of grants){
   assert.equal(g.granted,true)
   assert.notEqual(g.action,'DELETE')
   assert.ok(oitoActions[oitoKeys[g.resourceId-1]!].includes(g.action))
   if(index!==3)assert.notEqual(g.resourceId,4)
   data[g.resourceId-1]!.actions[g.action].directGranted=true
  }
  assert.equal(roleOf({subject:{isSystemAdmin:false},data} as AccessSnapshot),role.label)
  assert.deepEqual(scopeChanges(data,{...role.rights}),[])
  const revoke=scopeChanges(data,{...liveRoles[0].rights,view:false})
  assert.equal(revoke.length,count)
  assert.ok(revoke.every(c=>!c.granted))
 })
}
test('ОИТО — для доступа к данным обязателен просмотр раздела',()=>{
 const data=rows()
 data[1]!.actions.VIEW.effectiveGranted=true
 assert.equal(oitoSummary(data,'VIEW'),'Раздел закрыт')
 data[0]!.actions.VIEW.effectiveGranted=true
 assert.equal(oitoSummary(data,'VIEW'),'Реестр')
 assert.equal(oitoSummary(data,'UPDATE'),'Нет доступа')
 data[2]!.actions.VIEW.effectiveGranted=true
 assert.equal(oitoSummary(data,'VIEW'),'Реестр и справочники')
 data[2]!.isActive=false
 assert.ok(!scopeChanges(data,{...liveRoles[3].rights}).some(c=>c.resourceId===3))
})

test('ОИТ и ОИТО — разделение двух подразделений и их руководителей',()=>{
 const employee=(department:string,fullName:string,position='Инженер')=>({department,position,fullName,accountDisabled:false})
 const tech=Array.from({length:6},(_,i)=>employee(i===0?'Отдел информационно-технического обеспечения':'Отдел информационных технологий','ИТ '+i,i?'Инженер':'Начальник отдела'))
 const people=[...tech,employee('ОИТО','Не определён','Руководитель ОИТО'),employee('ОИнТО','Сотрудник'),employee(OINTO_TITLE,'Инженерный отдел','Начальник ОИТО')]
 assert.deepEqual(resolveItDirectory(people),{employeeCount:6,manager:{name:'ИТ 0',avatar:''}})
 assert.deepEqual(resolveOintoDirectory(people),{employeeCount:2,manager:{name:'Инженерный отдел',avatar:''}})
 for(const resolve of [resolveItDirectory,resolveOintoDirectory]){
  assert.deepEqual(resolve([employee('ОИТО','Сотрудник','Начальник отдела')]),{employeeCount:null,manager:null})
 }
 assert.equal(resolveOintoDirectory(tech).employeeCount,null)
 assert.equal(resolveItDirectory([employee('ОИТ','Сотрудник')]).employeeCount,1)
 assert.equal(resolveOintoDirectory([employee('ОИТ','Сотрудник')]).employeeCount,null)
 assert.deepEqual(scopeRows([{...rows()[0]!, key:'it.section'},{...rows()[1]!,key:'oito.registry'}],'ointo'),[])
})
