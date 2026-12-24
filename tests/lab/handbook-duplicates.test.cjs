// No database connection. Exercise the same validators and access guards used by the endpoints.
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {resolve,dirname}=require('node:path')
const ts=require('typescript')
function context(mocks={}){
  const modules=new Map()
  const run=(id,dir=process.cwd())=>{
    if(Object.hasOwn(mocks,id))return mocks[id]
    if(!id.startsWith('.')&&!id.startsWith('~~/'))return require(id)
    const path=resolve(id.startsWith('~~/')?process.cwd():dir,id.replace(/^~~\//,''))+'.ts'
    if(modules.has(path))return modules.get(path)
    const data={}
    modules.set(path,data)
    const js=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
    new Function('exports','require','useRuntimeConfig',js)(data,key=>run(key,dirname(path)),()=>({session:{password:'x'.repeat(32)}}))
    return data
  }
  return run
}
const load=context(),root='~~/server/services/lab/duplicates/'
const {matches,normalizedName,phrase,directories}=load('~~/shared/lab-duplicates')
const {validSelection}=load(root+'catalog')
const {assess}=load(root+'review')
const {verify}=load(root+'verify')
const {templateChanges}=load(root+'templates')
const selection={kind:'objects',target:10,anchor:10,ids:[10,15]}
const entries=[{id:10,name:'А',active:true},{id:15,name:'Б',active:true}]
const fixture=()=>({entries,selection,keep:entries[0],samples:[],locationList:[],docs:[],properties:[],participants:[],links:[],codes:[],
  receipts:[],makers:[],production:[],suppliers:[],templatePlan:[],agreements:[],types:[],parties:[]})
test('names keep road boundaries and stages, exact and alternative names match',()=>{
 const r={id:1,name:' М-4 «Дон» км 933–1024 ',detail:'Реконструкция дороги'}
 const rows=[r,{id:2,name:'м‐4 Дон км 933 - 1024'},{id:3,name:'М-4 Дон км 933–1025'},{id:4,name:'другой',detail:r.detail}]
 assert.deepEqual([...matches(rows,r,'objects').keys()],[2,4])
 assert.notEqual(normalizedName('км 6+001'),normalizedName('км 6+000'))
 assert.notEqual(normalizedName('IV ПК · VII'),normalizedName('IV ПК · VIII'))
 assert.notEqual(normalizedName('000-373'),normalizedName('000373'))
 assert.equal(matches([{id:8,name:'—'}],{id:9,name:'—'},'organizations').size,0)
})
test('only explicitly supported directories and positive integer identifiers',()=>{
 for(const data of [{kind:'constructor'},{kind:'users'},{anchor:9},{ids:[10,10]},{ids:[10,15,-2]},{ids:[10,15,'12']},
  {ids:[10]},{target:5},{ids:[10,15,1.1]},{ids:[10,15,2147483648]},{decisions:[null]},{decisions:[{id:1,keep:2,name:'a\0b'}]}])
   assert.throws(()=>validSelection({...selection,...data}),{statusCode:400})
 for(const kind of Object.keys(directories))assert.equal(validSelection({...selection,kind}).kind,kind)
 assert.equal(validSelection({...selection,kind:'organizations',ids:[10,15,-12]}).ids[0],-12)
})
function placeFixture(){
 const g=fixture()
 g.locationList=entries.map((r,i)=>({id:i+1,name:'Склад',testObjectId:r.id,testObject:r}))
 return g
}
test('two equal places require manual resolution, never silently combine',()=>{
 const g=placeFixture()
 assert.equal(assess(g).conflicts.length,1)
 assert.ok(assess(g).blocks.length)
 for(const decisions of [[{id:1,keep:1,name:'Склад'}],[{id:1,keep:2,name:'Склад'},{id:2,keep:1,name:'Склад'}],
  [{id:1,keep:1,name:'Склад'},{id:2,keep:2,name:'СКЛАД'}],[{id:1,keep:1,name:'Склад'},{id:2,keep:7,name:'Склад'}]]){
  g.selection={...selection,decisions}
  assert.ok(assess(g).blocks.length)
 }
 g.selection={...selection,decisions:[{id:1,keep:1,name:'Склад'},{id:2,keep:1,name:'Склад'}]}
 assert.deepEqual(assess(g).blocks,[])
 assert.equal(assess(g).places.get(2).keep,1)
 g.selection.decisions[1]={id:2,keep:2,name:'Склад 2'}
 assert.deepEqual(assess(g).blocks,[])
 assert.equal(assess(g).places.get(2).name,'Склад 2')
})
test('cross-object standalone merge and inactive survivor blocked',()=>{
 const g=placeFixture()
 g.selection={...selection,kind:'locations'}
 assert.ok(assess(g).blocks.length)
 const b=fixture();b.keep={...b.keep,active:false}
 assert.ok(assess(b).blocks.length)
})
test('project every link before committing, including duplicate pairs',()=>{
 const g=fixture()
 g.links=[{objectId:10,contractId:1},{objectId:15,contractId:1},{objectId:15,contractId:2}]
 const a=fixture();a.links=[{objectId:10,contractId:1}]
 assert.throws(()=>verify(g,a,{changedDocs:[]},10),{statusCode:409})
 a.links.push({objectId:10,contractId:2})
 assert.doesNotThrow(()=>verify(g,a,{changedDocs:[]},10))
})
test('template edits preserve unrelated text, avoid rewriting historical free search',async()=>{
 const data=[{objName:'Б'},{objName:'Б',exactFields:['objName'],other:'Б'}]
 const db={filterTemplate:{findMany:async()=>data.map((filters,id)=>({id,filters}))},rrdFilterTemplate:{findMany:async()=>[]}}
 const result=await templateChanges(db,selection,entries,entries[0],[])
 assert.equal(result.length,1)
 assert.equal(result[0].data.objName,'А')
 assert.equal(result[0].data.other,'Б')
})
test('all endpoints deny non-admins, impersonation, revoked sessions and soft-deleted users before reading payload',async()=>{
 for(const reason of ['ordinary','probe','revoked','deleted']){
  let read=false
  const run=context({'~~/server/utils/prisma':{prisma:{user:{findFirst:async()=>reason==='deleted'?null:{id:7}}}},
    '~~/server/services/access-subject':{accessSubject:()=>reason==='probe'?7:undefined},
    '~~/server/services/access-control.service':{getAccessActor:async()=>({user:{id:7,login:'operator'},isSystemAdmin:reason!=='ordinary'})},
    h3:{...require('h3'),setHeader(){},defineEventHandler:x=>x,readBody(){read=true}}})
  const event={context:{externalSessionRevoked:reason==='revoked'}}
  const endpoint=name=>run('~~/server/api/lab/duplicates/'+name).default(event)
  assert.deepEqual(await endpoint('access.get'),{allowed:false})
  for(const name of ['list.get','preview.post','merge.post'])await assert.rejects(endpoint(name),{statusCode:403})
  assert.equal(read,false)
 }
})
test('request must be same-origin JSON with explicit header',()=>{
 const run=context({'~~/server/utils/prisma':{},'~~/server/services/access-subject':{},'~~/server/services/access-control.service':{},
   h3:{...require('h3'),getHeader:(e,k)=>e[k]}})
 const {secretFor}=run(root+'access')
 const ok={'x-space-merge':'1','content-type':'application/json','sec-fetch-site':'same-origin'}
 assert.equal(secretFor(ok).length,32)
 for(const x of [{'content-type':'text/plain'},{'x-space-merge':'0'},{'sec-fetch-site':'cross-site'},{'sec-fetch-site':'same-site'}])
   assert.throws(()=>secretFor({...ok,...x}),{statusCode:403})
})
test('expired or unconfirmed plans fail before beginning a transaction',async()=>{
 const {perform}=load(root+'service')
 const data={selection,accepted:true,expires:Date.now()+1000,confirmation:phrase(10),token:'f'.repeat(64)}
 for(const patch of [{expires:0},{token:''},{confirmation:phrase(15)},{accepted:false}]){
   await assert.rejects(perform({}, {},'secret',{...data,...patch}),{statusCode:400})
 }
})
