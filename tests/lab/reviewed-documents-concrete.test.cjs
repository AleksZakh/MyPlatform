const test=require('node:test'),assert=require('node:assert/strict'),ts=require('typescript'),fs=require('node:fs')
function load(p,mocks={}){
  const mod={exports:{}}
  const compiled=ts.transpileModule(fs.readFileSync(p,'utf8'),{fileName:p,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}})
  new Function('require','exports','module',compiled.outputText)(x=>mocks[x]??require(x),mod.exports,mod)
  return mod.exports
}
const concrete=load('shared/lab-reviewed-documents/concrete.ts')
const {parseConcrete:parse,formatConcrete,emptyValues,emptyCatalog,valueAllowed,warningsFor}=concrete
const {displayRegistryMixture}=load('shared/lab-reviewed-documents/registry.ts')
for(const [raw,kind,expected] of [
  ['30 4 1300 8','БСТ','БСТ В30 П4 F₁ 300 W8'],
  ['30 4 2200 10','БСМ','БСМ В30 П4 F₂ 200 W10'],
  ['В20 П3','БСМ','БСМ В20 П3'],['20 3','БСМ','БСМ В20 П3'],
  ['БСМ В25 П4 F1 200 W6','БСТ','БСМ В25 П4 F₁ 200 W6'],
  ['БСТ 30 4','БСМ','БСТ В30 П4'],
  ['бсм b 3.5-п 1/f1300,w 12','БСТ','БСМ В3,5 П1 F₁ 300 W12'],
  ['B25P4F2200W8','БСТ','БСТ В25 П4 F₂ 200 W8'],
  ['В 25  П4 F 2 300 W8','БСТ','БСТ В25 П4 F₂ 300 W8'],
  ['БСМ В12,5 П2 F₁50 W2','БСТ','БСМ В12,5 П2 F₁ 50 W2'],
  ['100 5 11000 20','БСТ','БСТ В100 П5 F₁ 1000 W20'],
  ['w8 f1 150 п4 в30','БСТ','БСТ В30 П4 F₁ 150 W8']
])test('notation '+raw+' / '+kind,()=>{
  const result=parse(raw,kind)
  assert.equal(result.phase,'ready')
  assert.equal(result.display,expected)
  assert.equal(displayRegistryMixture('БСТ',result.canonical),expected)
  for(const text of [result.canonical,result.display])assert.deepEqual(parse(text),result)
})
test('missing frost method is never guessed',()=>{
  for(const raw of ['В25 П4 F300 W12','В25 П4 F 300 W12','25 4 300 12','В25 П4 F1000 W12','В25 П4 F200 W8','В25 П4 F150 W8']){
    const r=parse(raw)
    assert.equal(r.phase,'method',raw)
    assert.equal(r.values.m,'')
    assert.equal(r.canonical,'')
  }
  assert.equal(parse('В25 П4 F150 W8').alternate,'50')
})
test('unfinished, duplicate, noisy, malformed drafts must not turn into shorter records',()=>{
  for(const raw of ['БСТ','30','30 4 1300','В20 П4 W8','В20 П4 F1 200','В20 П4 F1 W2','В20 П3 F3 300 W8','В20 П3 П4','30 4 1300 8 99','В25 П4 test','В25 П4 F₁ 300 W8 W2','В25 П4 F₁','20 3 1 200','20 3\u0001']){
    assert.ok(parse(raw).error,raw)
    assert.equal(parse(raw).canonical,'',raw)
  }
  for(const raw of ['','-','—',' '])assert.equal(parse(raw).phase,'empty')
})
test('every partial selection round-trips, including method first and removal of F/W',()=>{
  for(const kind of ['БСТ','БСМ'])for(const m of ['1','2'])for(let mask=0;mask<32;mask++){
    const v={...emptyValues(kind),b:mask&1?'22,5':'',p:mask&2?'3':'',m:mask&4?m:'',f:mask&8?'300':'',w:mask&16?'8':''}
    assert.deepEqual(parse(formatConcrete(v),kind).values,v)
  }
})
test('range and deactivated values warn only, independently for the two methods',()=>{
  for(const [axis,min,max] of [['B','3,5','100'],['P','1','5'],['F1','50','1000'],['F2','100','300'],['W','2','20']]){
    for(const v of [min,max])assert.equal(valueAllowed(axis,v),true)
    for(const v of ['0','-1',String(+max+1),'', '2e2'])assert.equal(valueAllowed(axis,v),false)
  }
  const cat={...emptyCatalog(),B:['25'],P:['4'],F1:['300'],F2:['200'],W:['8']}
  const r=parse('25 4 1300 8')
  assert.deepEqual(warningsFor(r.values,cat),{})
  assert.ok(warningsFor({...r.values,m:'2'},cat).F2)
  const outside=parse('101 6 2500 30')
  assert.equal(outside.phase,'ready')
  assert.deepEqual(Object.keys(warningsFor(outside.values)).sort(),['B','F2','P','W'])
})
test('catalogue access checks precede writes and are independent of the registry editor',async()=>{
  const h3={defineEventHandler:f=>f,setHeader:()=>{},createError:x=>Object.assign(Error(),x),getHeader:e=>e.header,getQuery:e=>e.query,readBody:async e=>e.body}
  const seen=[]
  const mocks={h3,'~~/server/utils/prisma':{prisma:{rrdConcreteValue:{findMany:async()=>[{axis:'B',value:3.5}]},$transaction:()=>assert.fail('unauthorized write')}},
    '~~/shared/lab-reviewed-documents/catalog':{REVIEWED_DOCUMENTS_RESOURCE:'R',REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE:'D'},
    '~~/shared/lab-reviewed-documents/concrete':concrete,
    '~~/server/services/access-control.service':{requirePermission:async(e,r,a)=>{seen.push(r+a);if(e.reject===r+a)throw Error('denied')}},
    '~~/server/services/lab/reviewed-documents/dictionaries':{idOf:id=>id,invalid:msg=>{throw Error(msg)}}}
  const route='server/api/lab/reviewed-documents/concrete-values.'
  const get=load(route+'get.ts',mocks).default,post=load(route+'post.ts',mocks).default
  const event={context:{},header:'1',query:{},body:{axis:'B',value:'25'}}
  assert.deepEqual((await get(event)).B,['3,5']);assert.deepEqual(seen.splice(0),['RVIEW','RCREATE'])
  await assert.rejects(get({...event,query:{manage:'1'},reject:'DVIEW'}),/denied/)
  await assert.rejects(post({...event,header:''}),{statusCode:403})
  await assert.rejects(post({...event,context:{externalSessionRevoked:true}}),{statusCode:401})
  await assert.rejects(post({...event,reject:'DCREATE'}),/denied/)
  await assert.rejects(post({...event,body:{...event.body,id:1},reject:'DUPDATE'}),/denied/)
  await assert.rejects(post({...event,body:{axis:'F2',value:'500'}}),/диапазона/)
})
