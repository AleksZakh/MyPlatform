const {test}=require('node:test')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {setTimeout:delay}=require('node:timers/promises')
const ts=require('typescript'),vue=require('vue')
const modules={vue,'./reviewFeedback':{useReviewFeedback:()=>({notify(){},errors(){}})},
  '~~/shared/lab-reviewed-documents/registry':{emptySupplierNames:['','-','—','–','−']}}
const compile=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
for(const name of ['date','concrete','create','useReviewContract']){
  const key=name==='useReviewContract'?'~/composables/'+name:'~~/shared/lab-reviewed-documents/'+name
  const out={}
  new Function('require','exports',compile(readFileSync(key.replace('~~/','').replace('~/','app/')+'.ts','utf8')))(k=>modules[k],out)
  modules[key]=modules['./'+name]=out
}
function setup(t,component,bindings,fetch=()=>{}){
  const source=readFileSync('app/components/lab/reviewed-documents/'+component+'.vue','utf8').match(/<script setup[^>]*>([\s\S]*?)<\/script>/)[1]
  const ctx={exports:{},require:k=>modules[k],defineProps:()=>({kind:'materials'}),defineEmits:()=>()=>{},
    ref:vue.ref,computed:vue.computed,watch:vue.watch,nextTick:vue.nextTick,
    onMounted(){},onBeforeUnmount:f=>t.after(f),useRecordWindow:()=>({expanded:vue.ref(false)}),$fetch:fetch}
  const scope=vue.effectScope()
  t.after(()=>scope.stop())
  return scope.run(()=>new Function(...Object.keys(ctx),compile(source)+'\nreturn {'+bindings+'}')(...Object.values(ctx)))
}
test('late unfiltered response cannot replace the current material search after Enter',async t=>{
  const queue=[]
  const vm=setup(t,'ReviewLookup','toggle,enter,query,rows,busy,close',(url,opts)=>new Promise(resolve=>queue.push({...opts,resolve})))
  vm.toggle()
  await delay(15)
  vm.query.value='щеб'
  vm.enter({target:{value:'щеб'}})
  await delay(15)
  assert.equal(queue.length,2)
  assert.ok(queue[0].signal.aborted)
  assert.equal(queue[1].query.search,'щеб')
  queue[1].resolve({rows:[{id:2,name:'Щебень'}]})
  await delay(1)
  queue[0].resolve({rows:[{id:3,name:'PG 64-28'}]})
  await delay(1)
  assert.equal(vm.rows.value.length,1)
  assert.equal(vm.rows.value[0].name,'Щебень')
  assert.equal(vm.busy.value,false)
  vm.query.value='пес'
  assert.deepEqual(vm.rows.value,[])
  vm.close()
})
test('supplier follows contractor without interfering with the component manufacturer',t=>{
  const f=setup(t,'CreateReview','contractor,setSupplier,changeMaterial,lines,formBody,changeLayer')
  f.contractor.value={id:10,name:'А'}
  assert.equal(f.formBody().supplierId,10)
  assert.equal(f.formBody().materials[0].manufacturerId,null)
  f.setSupplier({id:11,name:'Б'})
  f.contractor.value={id:12,name:'В'}
  assert.equal(f.formBody().supplierId,11)
  f.setSupplier({id:13,name:'—'})
  assert.equal(f.formBody().supplierId,12)
  const line=f.lines.value[0]
  f.changeMaterial(line,{id:2,name:'Щебень'})
  line.manufacturer={id:15,name:'Завод'}
  f.changeMaterial(line,{id:2,name:'Щебень'})
  assert.equal(f.formBody().materials[0].manufacturerId,15)
  f.changeMaterial(line,{id:3,name:'Песок'})
  assert.equal(f.formBody().materials[0].manufacturerId,null)
  f.changeLayer({id:0,name:'Свой слой'})
  assert.equal(f.formBody().constructionLayerText,'Свой слой')
  assert.equal(f.formBody().constructionLayerId,null)
  f.changeLayer({id:22,name:'Верхний'})
  assert.equal(f.formBody().constructionLayerId,22)
  assert.equal(f.formBody().constructionLayerText,null)
})
test('document type controls mixture input and changing it clears an unrelated designation',t=>{
  const f=setup(t,'CreateReview','changeCode,submittedMixture,mixture')
  f.mixture.value='Старое'
  assert.equal(f.submittedMixture(),null)
  f.changeCode({id:1,code:'АБС'})
  assert.equal(f.mixture.value,'')
  f.mixture.value='А16Вн'
  assert.equal(f.submittedMixture(),'А16Вн')
  for(const [i,code] of ['ППР','РКК','РРК','ТК','ТР'].entries()){
    f.changeCode({id:i+2,code})
    assert.equal(f.mixture.value,'')
    f.mixture.value='Нельзя'
    assert.equal(f.submittedMixture(),null)
  }
})
test('the incoming date is bounded by the Moscow calendar date',()=>{
  const {reviewToday,collectReviewFieldErrors}=modules['./create']
  const today=reviewToday(new Date('2026-12-24T21:00:00Z'))
  assert.equal(today,'2026-12-25')
  assert.equal(reviewToday(new Date('2026-12-24T20:59:59Z')),'2026-12-24')
  const issue=incomingDate=>collectReviewFieldErrors({incomingDate},2026,{today}).incomingDate
  assert.equal(issue('25.12.2026'),undefined)
  assert.match(issue('26.12.2026'),/позже/)
})
