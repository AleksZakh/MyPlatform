// Isolated test. Replaces network, database and directory access with in-memory fixtures.
const assert=require('node:assert/strict'),fs=require('fs'),ts=require('typescript')
const dir=require('node:path').resolve(__dirname,'..')
function load(path,mocks={}) {
 const m={exports:{}}
 const js=ts.transpileModule(fs.readFileSync(dir+'/'+path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
 new Function('require','module','exports',js)(n=>Object.hasOwn(mocks,n)?mocks[n]:require(n),m,m.exports)
 return m.exports
}
const types=load('shared/types/access-management.ts')
const policy=load('shared/access/live-policy.ts',{'../types/access-management':types,'../lab-reviewed-documents/catalog':{REVIEWED_DOCUMENTS_RESOURCE:'lab.reviewed-documents'}})
const input=load('server/services/access-input.ts',{'../../shared/types/access-management':types})
const keys=[...policy.oitoKeys,'lab.materials','ointo.future','upts.objects','lab.reviewed-documents']
const writes=[],audits=[],denials=[]
const permission={createMany:async({data})=>writes.push(...data),deleteMany:async({where})=>writes.push(...where.OR)}
const tx={userPermission:permission,spaceGroupPermission:permission,departmentPermission:permission,domainGroupPermission:permission,userPermissionDeny:{findMany:async()=>[],deleteMany:async({where})=>assert.deepEqual(where.resourceId.in,[1,2,3,4]),createMany:async({data})=>denials.push(...data)},accessResource:{findMany:async({where})=>{assert.deepEqual(where.key.in,policy.oitoKeys);return policy.oitoKeys.map((key,i)=>({id:i+1,key}))}}}
const prisma={user:{findUnique:async()=>null},$transaction:async cb=>cb(tx)}
global.useRuntimeConfig=()=>({adminLogins:[]})
const auth={getAccessActor:async e=>({user:{id:9,login:'manager'},isSystemAdmin:e.admin}),requirePermission:async(e,key,action)=>{if(e.manager&&key==='ointo.access-admin'&&action==='UPDATE')return true;throw {statusCode:403}}}
const guard=load('server/services/department-access-guard.ts',{'./access-input':input,'./access-control.service':auth,'../../shared/access/live-policy':policy})
let managed=true,assigned=false
const snapshot=async (tx,kind,id)=>({subject:{id,kind,name:'X',isSystemAdmin:false},revision:'rev',data:keys.map((key,i)=>({id:i+1,key,type:i===0?'SECTION':i>3?'TABLE':'FEATURE',name:key,isActive:true,actions:Object.fromEntries(types.ACCESS_ACTIONS.map(a=>[a,{effectiveGranted:id===9&&managed&&i===3,domainGroups:[],directGranted:assigned&&i<3&&a==='VIEW',canGrant:policy.oitoSupports(key,a)}]))}))})
const service=load('server/services/department-access.ts',{'@prisma/client':{Prisma:{TransactionIsolationLevel:{}}},'../utils/prisma':{prisma},'../utils/auditLog':{writeAuditEvent:async o=>audits.push(o)},'./access-control.service':auth,'./access-management.service':{buildAccessSnapshot:snapshot},'./domain-group-access.service':{emptyDomainGroupContext:()=>({})},'./access-input':input,'./department-access-guard':guard,'../../shared/types/access-management':types,'../../shared/access/live-policy':policy})
const metadata=load('server/api/admin/access/departments.get.ts',{'h3':{setResponseHeader(){},defineEventHandler:f=>f},'../../../services/access-control.service':auth,'../../../services/department-access-guard':guard,'../../../../shared/access/live-policy':policy}).default
const evt={manager:true}
;require('node:test')('Проверка прав и сохранение назначений ОИТО',async()=>{
 assert.deepEqual((await metadata(evt)).scopes.map(r=>r.key),['ointo'])
 assert.deepEqual((await metadata({})).scopes,[])
 assert.ok((await metadata({admin:true})).scopes.some(r=>r.key==='ointo'))
 const base={scope:'ointo',kind:'user',ids:[6],rights:{...policy.liveRoles[1].rights},denied:null}
 assert.throws(()=>service.parseScopeRequest({...base,rights:{...base.rights,delete:true}}))
 assert.throws(()=>service.parseScopeRequest({...base,denied:['DELETE']}))
 await assert.rejects(service.departmentPlan({},base),e=>e.statusCode===403)
 await assert.rejects(service.departmentPlan(evt,{...base,scope:'lab'}),e=>e.statusCode===403)
 await assert.rejects(service.departmentPlan(evt,base,{'6':'stale'}),e=>e.statusCode===409)
 managed=false;await assert.rejects(service.departmentPlan(evt,base),e=>e.statusCode===403);managed=true
 for(const [kind,fk] of Object.entries({user:'userId',department:'departmentId',domainGroup:'domainGroupId',spaceGroup:'groupId'})){
  const x=service.parseScopeRequest({...base,kind,denied:kind==='user'?['CREATE']:null})
  writes.length=0
  const p=await service.departmentPlan(evt,x)
  assert.equal(writes.length,0)
  await service.departmentPlan(evt,x,{6:p.subjects[0].revision})
  assert.equal(writes.length,7)
  assert.ok(writes.every(w=>w[fk]===6&&w.resourceId<=3))
  assert.equal(audits.at(-1).resourceKey,'ointo.access-admin')
 }
 assert.deepEqual(denials.map(d=>d.resourceId),[2,3])
 assigned=true;writes.length=0
 const revoke={...base,rights:{...policy.liveRoles[0].rights,view:false}}
 const p=await service.departmentPlan(evt,revoke)
 await service.departmentPlan(evt,revoke,{6:p.subjects[0].revision})
 assert.deepEqual(writes.map(w=>w.resourceId),[1,2,3])
})
