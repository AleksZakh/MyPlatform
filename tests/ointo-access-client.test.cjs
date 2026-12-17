// Isolated test. Replaces network, database and directory access with in-memory fixtures.
const fs=require('node:fs'),assert=require('node:assert/strict'),ts=require('typescript'),vue=require('vue')
const dir=require('node:path').resolve(__dirname,'..')
const api={...vue,onMounted:()=>{},onBeforeUnmount:()=>{}}
function load(path,mocks={}){
 const m={exports:{}}
 const js=ts.transpileModule(fs.readFileSync(dir+'/'+path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
 new Function('require','module','exports',js)(n=>Object.hasOwn(mocks,n)?mocks[n]:require(n),m,m.exports)
 return m.exports
}
const types=load('shared/types/access-management.ts')
const policy=load('shared/access/live-policy.ts',{'../types/access-management':types,'../lab-reviewed-documents/catalog':{REVIEWED_DOCUMENTS_RESOURCE:'lab.reviewed-documents'}})
const {useLiveDepartmentAccess}=load('app/composables/useLiveDepartmentAccess.ts',{vue:api,'~~/shared/access/live-policy':policy})
const {useAccessMatrix}=load('app/composables/useAccessMatrix.ts',{vue:api})
const requests=[],state=new Map()
const all=[...policy.oitoKeys,'lab.materials','diagnostic.contracts','upts.objects','admin.users','ointo.future']
const data=all.map((key,i)=>({id:i+1,key,group:key,name:key,actions:Object.fromEntries(types.ACCESS_ACTIONS.map(a=>[a,{directGranted:false,effectiveGranted:false,canGrant:policy.oitoSupports(key,a),canRevoke:false}]))}))
global.useState=(k,init)=>{if(!state.has(k))state.set(k,vue.ref(init()));return state.get(k)}
global.useRoute=()=>({query:{}});global.useRouter=()=>({replace(){}})
global.$fetch=async (path,params={})=>{
 requests.push({path,params})
 if(path.endsWith('departments'))return {scopes:policy.accessScopes,isSystemAdmin:true}
 if(path.endsWith('subjects'))return {items:[],hasMore:false}
 if(path.endsWith('department-plan'))return {subjects:[{id:3,revision:'r'}]}
 return {data,actions:types.ACCESS_ACTIONS,subject:{id:3},summary:{},revision:'test'}
}
;require('node:test')('Шаблоны и индивидуальная матрица ОИТО',async()=>{
 const m=useLiveDepartmentAccess();await m.init()
 m.setRole('admin');m.scope.value='ointo';await vue.nextTick()
 assert.equal(m.role.value,'observer')
 assert.deepEqual(m.availableRoles.value.map(r=>r.key),['observer','editor','admin'])
 assert.deepEqual(m.availableCaps.value.map(c=>c.key),['view','create','update','manage'])
 m.setRole('admin')
 assert.equal(m.role.value,'admin');assert.equal(m.rights.value.delete,false);assert.equal(m.rights.value.restore,false)
 m.toggle(3);await vue.nextTick();await m.read();await m.preview()
 assert.equal(requests.at(-1).params.body.scope,'ointo');assert.equal(requests.at(-1).params.body.rights.manage,true)
 await m.apply()
 assert.equal(m.oitoRefresh.value,1)
 m.scope.value='lab';await vue.nextTick();assert.equal(m.role.value,'observer');assert.equal(m.availableRoles.value.length,4)
 const a=useAccessMatrix('spaceGroup',3,policy.oitoKeys),b=useAccessMatrix('spaceGroup',3,undefined,true)
 await a.load();await b.load()
 assert.deepEqual(a.rows.value.map(r=>r.key),policy.oitoKeys)
 assert.deepEqual(b.rows.value.map(r=>r.key),['admin.users'])
 a.toggle({resourceId:2,action:'UPDATE',granted:true});a.toggle({resourceId:6,action:'VIEW',granted:true})
 assert.equal(a.dirtyCount.value,2);assert.equal(b.dirtyCount.value,0)
 await a.apply()
 assert.deepEqual(requests.at(-1).params.body.changes.map(c=>[c.resourceId,c.action]),[[2,'VIEW'],[2,'UPDATE']])
})
