const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const read=p=>fs.readFileSync(p,'utf8');
function compile(src,file){const r=ts.transpileModule(src,{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});assert.deepEqual(r.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).map(d=>d.messageText),[],file);return r.outputText;}
function load(p,mocks={}){const m={exports:{}};new Function('require','module','exports',compile(read(p),p))(name=>Object.hasOwn(mocks,name)?mocks[name]:require(name),m,m.exports);return m.exports;}
const catalog=load('shared/lab-reviewed-documents/catalog.ts'), common=load('shared/lab-reviewed-documents/dictionaries.ts');
const resource=catalog.REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE;
const h3={createError:o=>Object.assign(Error(o.message||'HTTP'),o),defineEventHandler:f=>f,getHeader:(e,k)=>e.headers?.[k],readBody:async e=>e.body,getQuery:e=>e.query||{},setHeader:()=>{}};
const actor={id:7,login:'reviewer',authType:'DOMAIN'};
function fixture(){const audit=[],usage=[],writes=[],owner=load('server/services/usage-owner.ts'); const service=load('server/services/lab/reviewed-documents/dictionaries.ts',{'h3':h3,'~~/shared/lab-reviewed-documents/catalog':catalog,'~~/shared/lab-reviewed-documents/dictionaries':common,'~~/server/services/usage-owner':owner,'~~/server/utils/auditLog':{writeAuditEvent:async x=>audit.push(x),computeAuditDelta:(a,b)=>({before:a,after:b}),buildCreateAuditDelta:a=>a}}); const model={findUnique:async()=>null,findFirst:async()=>null,count:async()=>0,create:async({data})=>{writes.push(data);return {id:4,...data}},update:async({data})=>{writes.push(data);return {id:4,...data}}};const db={labReviewContract:{...model},labReviewCounterparty:{...model},labReviewConstructionLayer:{...model},labReviewDocumentType:{...model},labReviewedDocument:{...model},labReviewSupplierManufacturer:{...model},manufacturer:{...model},usageEvent:{create:async ({data})=>usage.push(data)}};return {audit,usage,writes,service,db};}
test('normalizes spaces and quotes; preserves hyphens',()=>assert.equal(common.normalizeDictionaryText('  АО\u00a0"Павловск  Неруд"\t5-20 мм '),'АО «Павловск Неруд» 5-20 мм'));
test('rejects unpaired quotes',()=>{for(const s of ['АО "Карьер','АО Карьер»','АО «Карьер'])assert.throws(()=>common.normalizeDictionaryText(s));});
test('dictionary input is validated and requires preview confirmation',()=>{const {service}=fixture();assert.throws(()=>service.textOf('  АО "Карьер"'),{statusCode:400});assert.throws(()=>service.textOf(''),{statusCode:400});assert.throws(()=>service.idOf('4'),{statusCode:400});assert.equal(service.textOf('АО «Карьер»'),'АО «Карьер»');});
test('creates contract with allowed fields only',async()=>{const f=fixture();await f.service.saveDictionary(f.db,'contracts',{number:'ДП-2026-01',title:'Объект',isActive:true,externalSource:'forged'});assert.deepEqual(f.writes,[{number:'ДП-2026-01',title:'Объект',isActive:true}]);});
test('duplicate contract blocked',async()=>{const f=fixture();f.db.labReviewContract.findFirst=async()=>({id:1});await assert.rejects(f.service.saveDictionary(f.db,'contracts',{number:'ДП-2026-01',isActive:true}),{statusCode:409});assert.equal(f.writes.length,0);});
test('counterparty requires at least one role; supports both',async()=>{const f=fixture();await assert.rejects(f.service.saveDictionary(f.db,'counterparties',{name:'АО «Карьер»',isActive:true,isSupplier:false,isContractor:false}),{statusCode:400});await f.service.saveDictionary(f.db,'counterparties',{name:'АО «Карьер»',isActive:true,isSupplier:true,isContractor:true});assert.equal(f.writes[0].isSupplier,true);assert.equal(f.writes[0].isContractor,true);});
test('new document code receives its own sequence',async()=>{const f=fixture();await f.service.saveDictionary(f.db,'types',{name:'Другой документ',code:'ДД',isActive:true});assert.deepEqual(f.writes[0].sequence,{create:{lastNumber:0}});});
test('existing code cannot be changed',async()=>{const f=fixture();f.db.labReviewDocumentType.findUnique=async()=>({id:4,code:'БСТ'});await assert.rejects(f.service.saveDictionary(f.db,'types',{id:4,name:'Новый',code:'ДД',isActive:true}),{statusCode:400});});
test('audit and usage share transaction and use server identity',async()=>{const f=fixture();await f.service.recordDictionary({context:{usageActor:actor}},f.db,'CREATE','test','LabReviewContract',4,undefined,{number:'ДП'},'rrd.dictionary.create');assert.equal(f.audit[0].resourceKey,resource);assert.equal(f.audit[0].db,f.db);assert.equal(f.audit[0].actorUserId,actor.id);assert.equal(f.usage[0].target,'rrd.dictionary.create');assert.equal(f.usage[0].source,'SERVER');});
function endpoint(deny){const f=fixture(),keys=[];let transactions=0;const handler=load('server/api/lab/reviewed-documents/dictionaries.post.ts',{'h3':h3,'~~/server/utils/prisma':{prisma:{$transaction:async cb=>{transactions++;return cb(f.db)}}},'~~/server/services/access-control.service':{requirePermission:async(e,k,a)=>{keys.push([k,a]);if(a===deny)throw h3.createError({statusCode:403});e.context.usageActor=actor;}},'~~/shared/lab-reviewed-documents/catalog':catalog,'~~/shared/lab-reviewed-documents/dictionaries':common,'~~/server/services/lab/reviewed-documents/dictionaries':f.service}).default;return {...f,handler,keys,transactions:()=>transactions};}
const event=body=>({context:{},headers:{'x-space-rrd':'1'},body});
test('mutation requires independent CREATE right before transaction',async()=>{const f=endpoint('CREATE');await assert.rejects(f.handler(event({kind:'layers',name:'Слой',isActive:true})),{statusCode:403});assert.deepEqual(f.keys,[[catalog.REVIEWED_DOCUMENTS_RESOURCE,'VIEW'],[resource,'VIEW'],[resource,'CREATE']]);assert.equal(f.transactions(),0);});
test('mutation rejects missing header and unsupported dictionary',async()=>{const f=endpoint();await assert.rejects(f.handler({context:{},body:{}}),{statusCode:403});await assert.rejects(f.handler(event({kind:'users'})),{statusCode:400});assert.equal(f.transactions(),0);});
test('contract-object link cannot detach if referenced by document',async()=>{const f=endpoint();f.db.labReviewContractObject={findUnique:async()=>({contractId:1,objectId:2}),delete:async()=>assert.fail('unexpected delete')};f.db.labReviewedDocument.count=async()=>1;await assert.rejects(f.handler(event({kind:'contractObjects',contractId:1,objectId:2,link:false})),{statusCode:409});assert.equal(f.audit.length,0);});
test('link creates association only for active contract and object',async()=>{const f=endpoint();f.db.labReviewContract.findFirst=async()=>({id:1});f.db.testObject={findFirst:async()=>({id:2})};f.db.labReviewContractObject={findUnique:async()=>null,create:async({data})=>f.writes.push(data)};await f.handler(event({kind:'contractObjects',contractId:1,objectId:2,link:true}));assert.deepEqual(f.writes,[{contractId:1,objectId:2}]);assert.equal(f.usage[0].target,'rrd.dictionary.link');});
test('material pagination renders all three choices, resets page and ignores stale loads',()=>{const s=read('app/components/lab/MaterialsForm.vue');assert.match(s,/v-model.number="pageSize"/);assert.match(s,/\[10, 25, 50\]/);assert.match(s,/watch\(pageSize, \(\) => \{\s*currentPage.value = 1;\s*loadMaterials/);assert.match(s,/request !== materialsRequest/);assert.match(s,/flex-1 min-h-0/);assert.match(s,/currentPage.value > totalPages.value/);});
test('permission resource is separately assignable and not automatically granted',()=>{const service=load('server/services/access-catalog.ts',{'../../shared/types/access-management':{ACCESS_ACTIONS:['VIEW','CREATE','UPDATE','DELETE']},'../../shared/ointo':{OINTO_RESOURCE:'ointo.section'},'../../shared/lab-reviewed-documents/catalog':catalog});assert.deepEqual(service.assignableActions({key:resource,type:'FEATURE'}),['VIEW','CREATE','UPDATE']);const sql=read('prisma/migrations/20261211170000_lab_reviewed_documents_dictionaries_access/migration.sql');assert.deepEqual([...sql.matchAll(/INSERT INTO (\w+)/gi)].map(x=>x[1]),['access_resources','department_resources']);});
test('all changed scripts transpile without syntax diagnostics',()=>{for(const p of ['app/components/lab/MaterialsForm.vue','app/components/lab/handbook.vue','app/components/lab/reviewed-documents/Dictionaries.vue']){const src=read(p).match(/<script setup[^>]*>([\s\S]*?)<\/script>/)[1];compile(src,p+'.ts');}compile(read('server/api/lab/reviewed-documents/dictionaries.get.ts'),'get.ts');});

test('GET checks both permissions and passes page size to database; audit and usage on same transaction',async()=>{const f=fixture(),keys=[],args=[];f.db.labReviewContract.findMany=async a=>{args.push(a);return [{id:1,number:'Д-01'}]};f.db.labReviewContract.count=async()=>55;const handler=load('server/api/lab/reviewed-documents/dictionaries.get.ts',{'h3':h3,'~~/server/utils/prisma':{prisma:{...f.db,$transaction:async cb=>cb(f.db)}},'~~/server/services/access-control.service':{requirePermission:async(e,k,a)=>{keys.push([k,a]);e.context.usageActor=actor;}},'~~/shared/lab-reviewed-documents/catalog':catalog,'~~/server/services/lab/reviewed-documents/dictionaries':f.service}).default;const result=await handler({context:{},query:{kind:'contracts',page:'2',pageSize:'25',search:'Д'}});assert.deepEqual(keys,[[catalog.REVIEWED_DOCUMENTS_RESOURCE,'VIEW'],[resource,'VIEW']]);assert.equal(args[0].skip,25);assert.equal(args[0].take,25);assert.equal(result.total,55);assert.equal(f.audit[0].db,f.db);assert.equal(f.usage[0].kind,'CLICK');assert.equal(f.usage[0].target,'rrd.dictionary.query');});

// v0.3d: distinguish normal read work from the short audit transaction.
test('read finishes outside transaction; audit and usage commit before response',async()=>{
  const f=fixture(),order=[];const client={...f.db,$transaction:async(cb,opts)=>{order.push('begin');assert.deepEqual(opts,{maxWait:5000,timeout:15000});await cb(f.db);order.push('commit');}};
  const result=await f.service.readAuditedDictionary({context:{usageActor:actor}},client,async db=>{assert.equal(db,client);order.push('read');return {rows:[1]};},'test','rrd.dictionary.query');
  assert.deepEqual(order,['read','begin','commit']);assert.deepEqual(result,{rows:[1]});assert.equal(f.audit[0].db,f.db);assert.equal(f.usage.length,1);
});
test('read failure does not create successful audit or enter transaction',async()=>{
  const f=fixture(),client={$transaction:async()=>assert.fail('unexpected transaction')};
  await assert.rejects(f.service.readAuditedDictionary({context:{usageActor:actor}},client,async()=>{throw Error('read failed')},'test'),/read failed/);assert.equal(f.audit.length,0);
});
test('audit timeout returns 503, no success or automatic retry',async()=>{
  const f=fixture();let reads=0,transactions=0;const client={$transaction:async()=>{transactions++;throw Object.assign(Error('expired'),{code:'P2028'});}};
  await assert.rejects(f.service.readAuditedDictionary({context:{usageActor:actor}},client,async()=>{reads++;return [1]},'test'),{statusCode:503});assert.equal(reads,1);assert.equal(transactions,1);
});
test('pool timeout on read maps to 503, no audit transaction',async()=>{
  const f=fixture(),client={$transaction:async()=>assert.fail('unexpected transaction')};
  await assert.rejects(f.service.readAuditedDictionary({context:{usageActor:actor}},client,async()=>{throw Object.assign(Error('pool'),{code:'P2024'})},'test'),{statusCode:503});
});

test('one organization can be only a producer or have all three roles',async()=>{
 for(const other of [false,true]){
  const f=fixture()
  await f.service.saveDictionary(f.db,'counterparties',{name:'АО «Карьер»',isActive:true,isSupplier:other,isContractor:other,isManufacturer:true})
  assert.equal(f.writes[0].isManufacturer,true)
  assert.equal(f.writes[0].isSupplier,other)
  assert.equal(f.writes[0].isContractor,other)
 }
})
test('Russian quotes, including nested names, are accepted',()=>{
 assert.equal(common.normalizeDictionaryText('АО «Щебеночный завод „Турдейский“»'),'АО «Щебеночный завод „Турдейский“»')
})

test('organization formatting preserves legal form and name',()=>{
 assert.equal(common.organizationLabel('ооо  А-Мост'), 'ООО «А-Мост»')
 assert.equal(common.organizationLabel('АО "МТТС"'), 'АО «МТТС»')
 assert.notEqual(common.organizationLabel('АО МТТС'),common.organizationLabel('ООО АМТТС'))
})
