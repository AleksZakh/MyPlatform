const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const read=p=>fs.readFileSync(p,'utf8');
function compile(src,file){const r=ts.transpileModule(src,{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});assert.deepEqual(r.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).map(d=>d.messageText),[],file);return r.outputText;}
function load(p,mocks={}){const m={exports:{}};new Function('require','module','exports',compile(read(p),p))(name=>Object.hasOwn(mocks,name)?mocks[name]:require(name),m,m.exports);return m.exports;}
const dir='shared/lab-reviewed-documents/',srv='server/services/lab/reviewed-documents/',api='server/api/lab/reviewed-documents/';
const date=load(dir+'date.ts'),create=load(dir+'create.ts',{'./date':date,'./concrete':load('shared/lab-reviewed-documents/concrete.ts')}),edit=load(dir+'edit.ts',{'./create':create}),layout=load(dir+'registry.ts'),catalog=load(dir+'catalog.ts');
const h3={createError:o=>Object.assign(Error(o.message||'HTTP'),o),defineEventHandler:f=>f,getRouterParam:(e,k)=>e.params?.[k],getHeader:(e,k)=>e.headers?.[k],readBody:async e=>e.body,setHeader:()=>{}};
const reg=load(srv+'registry.ts',{'h3':h3,'~~/shared/lab-reviewed-documents/date':date,'~~/shared/lab-reviewed-documents/registry':layout});
const actor={id:7,login:'rrd-test',authType:'DOMAIN'},event=()=>({context:{usageActor:actor},params:{id:'11'},headers:{'x-space-rrd':'1'}});
const opt=(id,name)=>({id,name});
const original=()=>({id:11,version:3,sequenceNumber:12,objectId:1,contractId:null,guaranteeLetterNumber:'ГП-01',incomingDate:new Date('2026-02-02'),incomingNumber:'0001',supplierId:null,contractorId:2,constructionLayerId:null,constructionLayerText:null,mixtureDescription:'В25 П4 F150 W8',documentTypeId:3,compositionNumber:null,status:'RECOMMENDED',note:'Старое примечание',object:opt(1,'Объект'),contractObject:null,supplier:null,contractor:opt(2,'Подрядчик'),constructionLayer:null,documentType:{...opt(3,'Бетон'),code:'БСТ'},reviewers:[{userId:7,user:{id:7,fullName:'Сотрудник'}}],materials:[{materialId:4,manufacturerId:5,material:opt(4,'Цемент'),manufacturer:opt(5,'Завод')}]});
function fixture(){const audit=[],usage=[],writes=[],queries=[],row=original();const model={findFirst:async a=>{queries.push(a);return {id:1,code:'БСТ'}},count:async a=>a.where.id.in.length};const db={rrdConcreteSpec:{upsert:async a=>writes.push(['spec',a]),deleteMany:async a=>writes.push(['clear',a])},user:{...model},testObject:{...model},labReviewContractObject:{...model},labReviewCounterparty:{...model},labReviewConstructionLayer:{...model},labReviewDocumentType:{...model},material:{...model},manufacturer:{...model},labReviewedDocument:{findFirst:async()=>row,updateMany:async a=>{writes.push(['update',a]);return {count:1}}},labReviewedDocumentReviewer:{deleteMany:async a=>writes.push(['reviewer.delete',a]),createMany:async a=>writes.push(['reviewer.create',a])},labReviewedDocumentMaterial:{deleteMany:async a=>writes.push(['material.delete',a]),createMany:async a=>writes.push(['material.create',a])},usageEvent:{create:async a=>usage.push(a.data)}};
const delta=(b,a)=>Object.fromEntries(Object.keys(a).filter(k=>JSON.stringify(b[k])!==JSON.stringify(a[k])).map(k=>[k,{before:b[k],after:a[k]}]));
const records=load(srv+'records.ts',{'h3':h3,'~~/server/utils/auditLog':{writeAuditEvent:async a=>audit.push(a),buildCreateAuditDelta:a=>a,computeAuditDelta:delta},'~~/server/services/usage-owner':{isStatisticsOwner:()=>false},'~~/server/utils/adCache':{adCache:{}},'~~/shared/lab-reviewed-documents/catalog':catalog,'~~/shared/lab-reviewed-documents/date':date,'~~/shared/lab-reviewed-documents/create':create});
const service=load(srv+'edit.ts',{'h3':h3,'./records':records});return {service,records,db,row,writes,queries,audit,usage};}
const getInput=async f=>(await f.service.editSnapshot(f.db,11)).input;
test('drag moves a whole column and preserves width and visibility, including hidden columns',()=>{const l=layout.normalizeRegistryLayout([{key:'object',width:321,visible:false}],true);const before=l.map(x=>x.key);const next=layout.reorderRegistryLayout(l,'object','attachments',true);assert.equal(next.at(-1).key,'object');assert.deepEqual(next.at(-1),{key:'object',width:321,visible:false});assert.deepEqual(l.map(x=>x.key),before);assert.equal(layout.reorderRegistryLayout(l,'id','id',true),l);assert.equal(layout.reorderRegistryLayout(l,'unknown','id',true),l);assert.equal(layout.reorderRegistryLayout(next,'object','basis',false)[0].key,'object');});
test('reordered layout roundtrip keeps order without ID; no restricted columns added',()=>{const l=layout.normalizeRegistryLayout(null,false);const next=layout.reorderRegistryLayout(l,'basis','note',true);assert.deepEqual(layout.normalizeRegistryLayout(JSON.parse(JSON.stringify(next)),false),next);assert.equal(next.at(-1).key,'basis');assert.ok(!next.some(x=>x.key==='id'));assert.ok(!next.some(x=>x.key==='materials'));});
test('edit and archive payload validation rejects forged system fields and version',async()=>{const f=fixture(),input=await getInput(f);assert.equal(edit.parseReviewEdit({version:3,input}).input.incomingDate,'02.02.2026');for(const v of [0,-1,1.5,'3',undefined,2147483647])assert.throws(()=>edit.parseReviewArchive({version:v}));assert.throws(()=>edit.parseReviewEdit({version:3,input:{...input,sequenceNumber:1}}));assert.throws(()=>edit.parseReviewArchive({version:3,archivedById:99}));});
test('snapshot restores options, date and previous reviewers; missing roster item remains visible',async()=>{const f=fixture(),s=await f.service.editSnapshot(f.db,11);assert.equal(s.version,3);assert.equal(s.input.incomingDate,'02.02.2026');assert.equal(s.lines[0].manufacturer.id,5);assert.equal(s.type.code,'БСТ');assert.deepEqual(f.service.mergeReviewers([opt(8,'Новый')],s.reviewers),[opt(8,'Новый'),opt(7,'Сотрудник (ранее выбран)')]);});
test('edit uses optimistic update, keeps sequence and unchanged historical references, logs actual delta',async()=>{const f=fixture(),input=await getInput(f);const r=await f.service.updateReview(event(),f.db,11,3,{...input,note:'Исправлено'},7,[]);assert.equal(r.sequenceNumber,12);assert.equal(r.version,4);assert.equal(f.writes.length,1);const a=f.writes[0][1];assert.deepEqual(a.where,{id:11,version:3,archivedAt:null});assert.deepEqual(a.data.version,{increment:1});for(const k of ['sequenceNumber','createdById','createdAt','archivedAt','previousDocumentId'])assert.equal(a.data[k],undefined);assert.deepEqual(f.audit[0].changes.note,{before:'Старое примечание',after:'Исправлено'});assert.equal(f.audit[0].changes.incomingDate,undefined);assert.equal(f.audit[0].category,'DATA');assert.equal(f.audit[0].db,f.db);assert.equal(f.usage[0].target,'rrd.record.update');});
test('letter replacement appends history and checks contract-object relation',async()=>{const f=fixture(),input=await getInput(f);await f.service.updateReview(event(),f.db,11,3,{...input,contractId:10,guaranteeLetterNumber:null},7,[]);assert.equal(f.writes[0][1].data.note,'Старое примечание\nсостав был рассмотрен по гарантийному письму № ГП-01');assert.ok(f.queries.some(a=>a.where.contractId===10&&a.where.objectId===1));});
test('new reviewers and materials must validate; changed children saved in same transaction scope',async()=>{const f=fixture(),input=await getInput(f);await f.service.updateReview(event(),f.db,11,3,{...input,reviewerIds:[7,8],materials:[{materialId:6,manufacturerId:5}]},7,[8]);assert.deepEqual(f.writes.map(x=>x[0]),['update','reviewer.delete','reviewer.create','material.delete','material.create']);assert.deepEqual(f.writes.at(-1)[1].data,[{materialId:6,manufacturerId:5,documentId:11,position:1}]);assert.deepEqual(f.audit[0].changes.reviewerIds.after,[7,8]);});
test('stale version or document type change is rejected before writes',async()=>{const f=fixture(),input=await getInput(f);await assert.rejects(f.service.updateReview(event(),f.db,11,2,input,7,[]),{statusCode:409});await assert.rejects(f.service.updateReview(event(),f.db,11,3,{...input,documentTypeId:4},7,[]),{statusCode:409});assert.equal(f.writes.length,0);assert.equal(f.audit.length,0);});
test('concurrent version change after reading prevents child writes and audit',async()=>{const f=fixture(),input=await getInput(f);f.db.labReviewedDocument.updateMany=async()=>({count:0});await assert.rejects(f.service.updateReview(event(),f.db,11,3,{...input,reviewerIds:[7,8]},7,[8]),{statusCode:409});assert.equal(f.writes.length,0);assert.equal(f.audit.length,0);});
test('archive is soft and optimistic; no counter changes or child deletes; audit and usage',async()=>{const f=fixture();await f.service.archiveReview(event(),f.db,11,3,7);assert.equal(f.writes.length,1);const a=f.writes[0][1];assert.deepEqual(a.where,{id:11,version:3,archivedAt:null});assert.equal(a.data.archivedById,7);assert.ok(a.data.archivedAt instanceof Date);assert.equal(a.data.sequenceNumber,undefined);assert.equal(f.audit[0].action,'DELETE');assert.equal(f.usage[0].target,'rrd.record.archive');assert.equal(f.audit[0].changes.archivedById.before,null);});
test('archive conflict, audit failure propagates and no success on failure',async()=>{const f=fixture();await assert.rejects(f.service.archiveReview(event(),f.db,11,2,7),{statusCode:409});assert.equal(f.writes.length,0);f.db.usageEvent.create=async()=>{throw Error('usage failed')};await assert.rejects(f.service.archiveReview(event(),f.db,11,3,7),/usage failed/);});
test('serializable transaction policy, no automatic retry; known errors map to HTTP 409/503',async()=>{const f=fixture();for(const [code,statusCode] of [['P2034',409],['P2028',503]]){let calls=0;await assert.rejects(f.service.reviewWrite({$transaction:async(cb,opts)=>{calls++;assert.deepEqual(opts,{isolationLevel:'Serializable',maxWait:5000,timeout:15000});throw Object.assign(Error(),{code})}},()=>null),{statusCode});assert.equal(calls,1);}});
function handler(file,denied){const calls=[],f=fixture();const fn=load(api+file+'.ts',{'h3':h3,'~~/server/utils/prisma':{prisma:{$transaction:async cb=>cb(f.db)}},'~~/server/services/access-control.service':{requirePermission:async(e,k,a)=>{calls.push(a);if(a===denied)throw h3.createError({statusCode:403});return {userId:7}}},'~~/shared/lab-reviewed-documents/catalog':catalog,'~~/shared/lab-reviewed-documents/edit':edit,'~~/shared/lab-reviewed-documents/create':create,'~~/server/services/lab/reviewed-documents/registry':reg,'~~/server/services/lab/reviewed-documents/records':{reviewerOptions:async()=>[],readReview:async(e,d,cb)=>cb()},'~~/server/services/lab/reviewed-documents/edit':f.service}).default;return {fn,calls,f};}
test('edit, edit snapshot and archive reject ordinary creators before data access',async()=>{for(const [file,action] of [['records/[id].patch','UPDATE'],['records/[id]/edit.get','UPDATE'],['records/[id]/archive.post','DELETE']]){const h=handler(file,action);await assert.rejects(h.fn(event()),{statusCode:403});assert.deepEqual(h.calls,['VIEW','CREATE',action]);assert.equal(h.f.writes.length,0);}});
test('write endpoints require explicit header and actor identity',async()=>{for(const file of ['records/[id].patch','records/[id]/archive.post']){const h=handler(file);await assert.rejects(h.fn({...event(),headers:{}}),{statusCode:403});assert.deepEqual(h.calls,[]);await assert.rejects(h.fn({...event(),context:{usageActor:{id:99}}}),{statusCode:401});assert.equal(h.f.writes.length,0);}});
test('authorized archive endpoint uses version from request, no hard delete',async()=>{const h=handler('records/[id]/archive.post');const r=await h.fn({...event(),body:{version:3}});assert.deepEqual(r,{id:11,ok:true});assert.deepEqual(h.calls,['VIEW','CREATE','DELETE']);assert.equal(h.f.writes[0][1].where.version,3);});
test('new client scripts transpile and drag handles do not wrap editable inputs',()=>{for(const file of ['CreateReview','ReviewDetails','ReviewWorkspace']){const s=read('app/components/lab/reviewed-documents/'+file+'.vue');compile(s.match(/<script setup[^>]*>([\s\S]*?)<\/script>/)[1],file+'.ts');}const s=read('app/components/lab/reviewed-documents/ReviewWorkspace.vue');assert.match(s,/rrd-resize/);assert.match(s,/@pointerdown.stop.prevent=/);assert.match(s,/reorderVisibleRegistryColumns\(layout.value/);assert.match(s,/@update:model-value="moveHeaders"/);assert.doesNotMatch(s,/<input[^>]+draggable/);});

test('BST edit preserves untouched historical spelling but validates and normalizes changed frost values',async()=>{const f=fixture(),input=await getInput(f);await f.service.updateReview(event(),f.db,11,3,{...input,note:'Уточнение'},7,[]);assert.equal(f.writes[0][1].data.mixtureDescription,input.mixtureDescription);const g=fixture(),ginput=await getInput(g);await g.service.updateReview(event(),g.db,11,3,{...ginput,mixtureDescription:'B25 W8 П4 F₂300'},7,[]);assert.equal(g.writes[0][1].data.mixtureDescription,'БСТ В25 П4 F2 300 W8');const h=fixture(),hinput=await getInput(h);await assert.rejects(h.service.updateReview(event(),h.db,11,3,{...hinput,mixtureDescription:'В25 П4 F300 W8'},7,[]),{statusCode:400});assert.equal(h.writes.length,0);});
test('Excel-only signature survives ordinary edits, cannot be replaced through the form',async()=>{
 const f=fixture()
 f.row.reviewers=[]
 f.row.pendingReviewer={name:'Сотрудник А. Б.'}
 const snapshot=await f.service.editSnapshot(f.db,11)
 assert.equal(snapshot.historicalName,f.row.pendingReviewer.name)
 const {input}=edit.parseReviewEdit({version:3,input:snapshot.input})
 assert.deepEqual(input.reviewerIds,[])
 await assert.rejects(f.service.updateReview(event(),f.db,11,3,{...input,reviewerIds:[7]},7,[7]),{statusCode:409})
 await f.service.updateReview(event(),f.db,11,3,{...input,note:'Текст'},7,[])
 assert.equal(f.writes.length,1)
 assert.ok(!('pendingReviewerId' in f.writes[0][1].data))
})
test('empty IDs need stored history and cannot be forged via create or patch',async()=>{
 const f=fixture(),input={...await getInput(f),reviewerIds:[]}
 assert.throws(()=>create.parseReviewCreate(input))
 assert.throws(()=>edit.parseReviewEdit({version:3,input:{...input,pendingReviewerId:8}}))
 await assert.rejects(f.service.updateReview(event(),f.db,11,3,input,7,[]),{statusCode:409})
 assert.equal(f.writes.length,0)
})
test('history ID has its own filter namespace',()=>{
 assert.deepEqual(reg.registryQuery({reviewersChoice:'history:18'},false).where.AND,[{pendingReviewerId:18}])
 for(const q of [{reviewersChoice:'history:0'},{reviewersChoice:'history:-1'},{contractorChoice:'history:8'}])
   assert.throws(()=>reg.registryQuery(q,true),{statusCode:400})
})
const hservice=load(srv+'historical-reviewers.ts',{'h3':h3,'./records':{}})
test('bulk association requires explicit account, source and current count',()=>{
 const valid={id:2,count:14,userId:44}
 assert.deepEqual(hservice.linkInput(valid),valid)
 for(const invalid of [null,{},[],{...valid,id:0},{...valid,userId:1.5},{...valid,count:'14'},{...valid,actorId:17}]){
   assert.throws(()=>hservice.linkInput(invalid),{statusCode:400})
 }
})
test('bulk association endpoints reject a temporary manager and revoked sessions',async()=>{
 for (const method of ['get','post']){
   let checks=0
   const fn=load(api+'historical-reviewers.'+method+'.ts',{
    'h3':h3,'~~/server/utils/prisma':{prisma:{}},
    ['~~/'+srv+'temporary-access']:{requirePermanentAdmin:async()=>{checks++;throw h3.createError({statusCode:403})}},
    ['~~/'+srv+'records']:{},['~~/'+srv+'edit']:{},['~~/'+srv+'historical-reviewers']:hservice}).default
   await assert.rejects(fn({context:{externalSessionRevoked:true}}),{statusCode:401})
   if(method==='post')await assert.rejects(fn({...event(),headers:{}}),{statusCode:403})
   assert.equal(checks,0)
   await assert.rejects(fn(event()),{statusCode:403})
   assert.equal(checks,1)
 }
})
