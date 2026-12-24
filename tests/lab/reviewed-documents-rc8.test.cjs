const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const Excel = require('exceljs')
const root = path.resolve(__dirname, '../..')
const cache = new Map()
function load(name) {
  const file = path.join(root, name + '.ts')
  if (cache.has(file)) return cache.get(file)
  const script = ts.transpileModule(fs.readFileSync(file,'utf8'), {
    compilerOptions: { target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.CommonJS, esModuleInterop:true },
  })
  const value = {}
  new Function('require','exports', script.outputText)(id => {
    if (id.startsWith('~~/')) return load(id.slice(3))
    if (id.startsWith('./')) return load(path.join(path.dirname(name),id))
    if (id==='h3') return {createError: opts=>Object.assign(new Error(),opts)}
    return require(id)
  },value)
  cache.set(file,value)
  return value
}
const base = 'shared/lab-reviewed-documents/'
const services = 'server/services/lab/reviewed-documents/'
const {shortName, reviewerNames, supplierName, emptyRegistryFilters, registryFilterQuery} = load(base+'registry')
const {registryQuery} = load(services+'registry')
const {cleanDraft} = load(base+'filter-template')
const {exportColumns,writeRegistry} = load(services+'registry-export')
test('display uses short names without changing source data or losing historic reviewers',()=>{
  for (const n of ['Иванов Иван Иванович','Иванов И. И.','Иванов И.И.','И. И. Иванов']) assert.equal(shortName(n),'Иванов И.И.')
  assert.equal(shortName('ivanov_ii'),'ivanov_ii')
  assert.equal(shortName(''),'—')
  const r={reviewers:[{user:{fullName:'Соловьёв Пётр Ильич'}},{user:{fullName:'Ким Анна'}}]}
  assert.equal(reviewerNames(r),'Соловьёв П.И., Ким А.')
  assert.equal(reviewerNames({...r,pendingReviewer:{name:'Иванова Анна Ивановна'}}),'Иванова А.И.')
  assert.equal(r.reviewers[0].user.fullName,'Соловьёв Пётр Ильич')
})
test('suppliers fall back only for missing names and dash placeholders',()=>{
  const contractor={name:'Строитель'}
  for(const supplier of [null,{name:'—'},{name:'-'},{name:' – '},{name:''}])assert.equal(supplierName({contractor,supplier}),contractor.name)
  assert.equal(supplierName({contractor,supplier:{name:'А-Б'}}),'А-Б')
})
test('multiple selected materials are paired with their producer and removed for restricted viewers',()=>{
  const q={materialIds:'12,25',manufacturersChoice:'id:5'}
  assert.deepEqual(registryQuery(q,true).where.AND,[{materials:{some:{materialId:{in:[12,25]},manufacturerId:5}}}])
  assert.throws(()=>registryQuery(q,false),{statusCode:403})
  for(const s of ['0','1,0','1,,2','-1','a',Array(101).fill(1).join(',')])
    assert.throws(()=>registryQuery({materialIds:s},true),{statusCode:400})
  const draft={filters:{...emptyRegistryFilters(),search:'quick',materialIds:q.materialIds},choices:{manufacturers:'id:5'},materials:['А','Б']}
  const clean=cleanDraft(draft,false)
  assert.deepEqual(clean.materials,[])
  assert.equal(clean.filters.search,'')
  assert.deepEqual(registryFilterQuery(clean.filters,clean.choices,false),emptyRegistryFilters())
  assert.deepEqual(cleanDraft(draft,true).materials,['А','Б'])
  assert.throws(()=>cleanDraft({...draft,materials:[]},true))
})
test('Excel column whitelist rejects duplicate, hidden administrative, internal and empty keys',()=>{
  for(const key of ['id','author','createdAt','manufacturers','madeUp'])assert.throws(()=>exportColumns('visible',key,false),{statusCode:403})
  for(const key of ['','object,object',null])assert.throws(()=>exportColumns('visible',key,true),{statusCode:400})
  assert.throws(()=>exportColumns('all','object',true),{statusCode:400})
  assert.equal(exportColumns('all',undefined,false).columns.some(x=>x.key==='author'),false)
  assert.equal(exportColumns('all',undefined,true).columns.some(x=>x.key==='author'),true)
})
test('ExcelJS reads visible columns in screen order and a full export with a separate component sheet',async()=>{
  const record={id:3,sequenceNumber:5,object:{name:'М-4'},incomingDate:new Date('2026-12-22'),incomingNumber:'0003',
    status:'RECOMMENDED',documentType:{code:'БСТ'},supplier:null,contractor:{name:'Строй'},
    reviewers:[{user:{fullName:'Попов Иван Иванович'}}],
    materials:[{position:1,material:{name:'Песок'},manufacturer:{name:'Карьер'}}]}
  const db={labReviewedDocument:{findMany: async args=>{
    assert.deepEqual(args.orderBy,[{createdAt:'desc'},{id:'desc'}])
    assert.equal(args.select.createdBy,undefined)
    return [record]
  }}}
  for (const mode of ['visible','all']) {
    const columns=exportColumns(mode,mode==='visible'?'supplier,object,reviewers,materials':undefined,false)
    const data=await writeRegistry(db,{archivedAt:null},columns,false)
    const book=new Excel.Workbook()
    await book.xlsx.load(data)
    const sheet=book.getWorksheet('Реестр')
    assert.equal(sheet.rowCount,2)
    if(mode==='visible'){
      assert.equal(book.worksheets.length,1)
      assert.deepEqual(sheet.getRow(1).values.slice(1),['Поставщик смеси','Наименование объекта','Исполнитель','Материалы и производители'])
      assert.deepEqual(sheet.getRow(2).values.slice(1),['Строй','М-4','Попов И.И.','1. Песок → Карьер'])
    } else {
      assert.deepEqual(book.getWorksheet('Компоненты').getRow(2).values.slice(1),[3,1,'Песок','Карьер'])
      assert.ok(!sheet.getRow(1).values.includes('Автор записи'))
    }
  }
})
