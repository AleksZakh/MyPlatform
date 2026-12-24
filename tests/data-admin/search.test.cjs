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
const load=context()
const {defaults,pairId}=load('~~/shared/data-admin/types')
const {scan}=load('~~/shared/data-admin/scan')
const {compare,prepare,dictionary,distance}=load('~~/shared/data-admin/matcher')
const {registry,resolve:source}=load('~~/server/services/data-admin/sources')
const {change}=load('~~/server/services/data-admin/service')
const rules=[...readFileSync('prisma/migrations/20261224210000_data_admin/migration.sql','utf8').matchAll(/\('\*','([^']+)','([^']+)'\)/g)]
  .map(([,term,expansion],i)=>({term,expansion,scope:'*',id:i+1,revision:1}))
const row=(name,i)=>({name,id:String(i+1),detail:'',pins:{},aliases:[],active:true})
const data=(names,kind='objects',options={})=>({cards:names.map(row),rules,kind,options:{...defaults,...options},exclusions:[]})
const check=(...args)=>scan(data(...args))
const pair=(a,b,k='objects',o={})=>{
  const job=data([a,b],k,o)
  return compare(...job.cards.map(e=>prepare(e,k,dictionary(rules),job.options)),k,job.options)
}
test('every exposed model has a unique projection, unknown keys are rejected and only the nine adapters support merging',()=>{
  assert.ok(registry().size>=90)
  for(const key of [undefined,'users','User.passwordHash','constructor','__proto__','WorkTaskComment','data_match_rules','User.login', ['objects']])
    assert.throws(()=>source(key),{statusCode:400})
  assert.equal([...registry().values()].filter(e=>e.merge).length,9)
  for(const s of ['DiagnosticWork.name','UptsProject.project.name','OintoAsset.serialNumber','Manufacturer.name','LibraryBook.title','User.fullName'])assert.ok(source(s))
  assert.match(readFileSync('server/api/admin/guard.get.ts','utf8'),/\/admin\/data/)
  assert.match(readFileSync('shared/navigation/catalog.ts','utf8'),/\/admin\/data'.*adminOnly: true/)
  assert.doesNotMatch(readFileSync('app/components/lab/handbook.vue','utf8'),/MergeWindow/)
})
test('new endpoints fail closed before a read or write for non-admins and impersonation',async()=>{
  for(const reason of ['user','probe','revoked','inactive']){
    let called=0
    const run=context({'~~/server/utils/prisma':{prisma:{user:{findFirst:async()=>reason==='inactive'?null:{id:1}},$transaction(){called++}}},
      '~~/server/services/access-control.service':{getAccessActor:async()=>({isSystemAdmin:reason!=='user',user:{login:'admin',id:1}})},
      '~~/server/services/access-subject':{accessSubject:()=>reason==='probe'?4:undefined},
      'h3':{...require('h3'),setHeader(){},defineEventHandler:fn=>fn,readBody(){called++},getQuery(){called++}}})
    for(const url of ['sources.get','list.get','change.post','links.post']){
      const handler=run('~~/server/api/admin/data/'+url).default
      await assert.rejects(handler({context:{externalSessionRevoked:reason==='revoked'}}),{statusCode:403})
    }
    assert.equal(called,0)
  }
})
test('scope and operation cannot identify a client-supplied SQL table or arbitrary update',async()=>{
  for(const x of [{scope:'User',op:'rule'},{scope:'*',op:'exclude'},{scope:'__proto__',op:'exclude'},{scope:'materials',op:null}]){
    await assert.rejects(change({}, {},x),{statusCode:400})
  }
})
test('adjacent transposition, substitutions, missing and extra letters, brand vs abbreviation',()=>{
  assert.equal(distance('строка','сторка'),1)
  for(const [a,b] of [['Автодор','Автодорр'],['Ростовская','Ростовкая'],['Черниговка','Черниговкаа'],['Строительство','Строителсьтво'],['Бетоника','Битоника']]){
    assert.ok(pair(a,b).score>=85)
    assert.equal(pair(a,b,'general',{typos:false,partial:false}).score,0)
  }
})
test('road codes, omitted details, reordered words and abbreviation dictionary',()=>{
  assert.equal(rules.length,16)
  const a='КР а/д М-4 Дон км 933–1024',b='Капитальный ремонт автомобильной дороги М-4 «Дон» км 933–1024'
  assert.equal(pair(a,b).score,98)
  assert.ok(pair('РЕК М-4 км 933-км 1024','Реконструкция автомобильной дороги М-4 «Дон» на участке км 933–1024').score>=85)
  assert.equal(pair('Щебень фр. 5-20','Щебень фракция 5–20','materials').score,98)
  assert.equal(pair('Щебень фр. 5-20','Щебень фракция 5–20','materials',{abbreviations:false,typos:false,partial:false}).score,0)
  assert.equal(pair('Материал щебень','Щебень материал','materials').score,97)
  assert.equal(pair('Материал щебень','Щебень материал','materials',{reorder:false}).score,0)
  assert.equal(pair('Иванов Иван Иванович','Иванов И.И.','inspectors').score,94)
  assert.ok(pair('Отчёт','Итоговый отчёт','general').score<85)
  assert.ok(pair('М4 Дон 933–1024','Реконструкция автомобильной дороги М-4 «Дон» на участке км 933–1024').score>=85)
  assert.ok(pair('Автомагистраль','Автомагист','general').score>=85)
})
test('local rule overrides the global rule without a recursive expansion',()=>{
 const job=data(['ОТК','Отдел контроля'],'general')
 job.rules=[{term:'отк',expansion:'отдел контроля',scope:'special'},{term:'отк',expansion:'отдел',scope:'*'}]
 assert.equal(scan(job).groups.length,1)
 assert.equal(dictionary(job.rules).get('отк'),'отдел контроля')
})
test('critical differences never pass the ordinary groups filter',()=>{
 for(const [kind,a,b] of [
   ['objects','М-4 км 933–1024','М-4 км 933–974'],['objects','М-1 IV ПК VII этап','М-1 IV ПК VIII этап'],
   ['objects','М-4 км 933–974','М-5 км 933–974'],['materials','Щебень фр. 5–20','Щебень фр. 20–40'],
   ['materials','БСТ В30 П4','БСТ В35 П4'],['materials','Щебень 5 см','Щебень 5 мм'],
   ['organizations','ООО «Ромашка»','АО «Ромашка»'],['inspectors','Иванов И.И.','Иванов И.А.'],
   ['contracts','ДМ12-2024-574','ДМ12-2024-575'],['locations','Км 6+000','Км 6+001'],
   ['layers','Слой верхний','Слой нижний'],['plps','ПЛП № 51','ПЛП № 52']]){
   assert.ok(pair(a,b,kind).differences.length,kind+' '+a)
   assert.equal(check([a,b],kind).groups.length,0)
 }
 assert.ok(check(['БСТ В30 П4','БСТ В35 П4'],'materials',{conflicts:true}).groups[0].conflict)
})
test('same label but different parents or codes require explicit conflict review',()=>{
 for(const kind of ['locations','types']){
   const job=data(['Склад','Склад'],kind)
   job.cards.forEach((c,i)=>c.pins={key:String(i+1)})
   assert.equal(scan(job).hidden,1)
   job.options.conflicts=true
   assert.equal(scan(job).groups[0].conflict,true)
 }
})
test('aliases cannot form a transitive group, modes are separate, search includes inactive rows',()=>{
 const job=data(['Север','Восток','Юг'],'organizations')
 job.cards[1].aliases=['Север','Юг']
 job.cards[2].active=false
 assert.deepEqual(scan(job).groups.map(g=>g.ids.join('')).sort(),['12','23'])
 job.options.mode='similar'
 assert.equal(scan(job).groups.length,0)
 assert.equal(check(['Ростовская','Ростовкая'],'general',{mode:'exact'}).groups.length,0)
 assert.equal(check(['Ростовская','Ростовкая'],'general',{threshold:95}).groups.length,0)
 assert.deepEqual(check([' — ','-','','']).groups,[])
})
test('one negative decision cannot suppress other pairs or re-enter a group via a third member',()=>{
 const job=data(['АБЗ','АБЗ','АБЗ','АБЗ'])
 job.exclusions=[{a:'1',b:'3',stale:false}]
 const result=scan(job)
 const pairs=new Set()
 for(const g of result.groups)for(const a of g.ids)for(const b of g.ids)if(a!==b)pairs.add(pairId(a,b))
 assert.equal(pairs.size,5)
 assert.ok(!pairs.has(pairId('3','1')))
 job.exclusions[0].stale=true
 assert.equal(scan(job).groups[0].ids.length,4)
})
test('real ODIS work catalogue can be scanned without mutating the source and exact duplicates are retained',()=>{
 const names=JSON.parse(readFileSync('data/diagnostic-legacy-works.json','utf8')).map(r=>r.name)
 const job=data(names,'general'),before=JSON.stringify(job)
 const result=scan(job)
 assert.equal(JSON.stringify(job),before)
 assert.ok(result.groups.length&&result.groups.some(g=>g.exact)&&result.hidden)
})
test('index handles the last pair, duplicate blocks, progress and deterministic output',()=>{
 const job=data(Array.from({length:12000},(_,i)=>i<150?'Щебень':i>11997?'Цемент':'Блок '+i),'materials',{mode:'exact'})
 let p=-1
 const result=scan(job,n=>{assert.ok(n>=p);p=n})
 assert.equal(p,100)
 assert.deepEqual(result.groups.map(g=>g.ids.length),[150,2])
 assert.deepEqual(result.groups[1].ids,['11999','12000'])
})

test('known departments stay isolated and mixed resources use a manual allow-list',async()=>{
 const {linkScope,connections}=load('~~/server/services/data-admin/links')
 const objects=linkScope(source('objects'))
 assert.ok(objects.auto&&objects.targets.length>1)
 for(const s of registry().values()){
   const p=linkScope(s)
   if(p.auto)assert.ok(p.targets.every(t=>t.unit===s.unit))
 }
 const manufacturers=linkScope(source('Manufacturer.name'))
 assert.ok(manufacturers.auto&&!manufacturers.targets.some(t=>t.unit==='ОИНТО'))
 const common=linkScope(source('User.fullName'))
 assert.ok(!common.auto&&common.targets.length>0)
 assert.ok(!common.targets.some(t=>/Password|Chat|Session/.test(t.key)))
 for(const [scope,targets] of [['User.fullName',[]],['objects',['User']],['objects',['OintoAsset']],['SpaceGroup.name',['UserPermission']]]){
   await assert.rejects(connections({}, {scope,targets,a:'1',b:'2'}),{statusCode:400})
 }
})
