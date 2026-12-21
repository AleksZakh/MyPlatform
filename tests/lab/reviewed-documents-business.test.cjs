const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const read=p=>fs.readFileSync(p,'utf8');
function load(p,mocks={}){const r=ts.transpileModule(read(p),{fileName:p,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});assert.deepEqual(r.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error),[],p);const m={exports:{}};new Function('require','module','exports',r.outputText)(n=>Object.hasOwn(mocks,n)?mocks[n]:require(n),m,m.exports);return m.exports;}
const S='shared/lab-reviewed-documents/',V='server/services/lab/reviewed-documents/',A='server/api/lab/reviewed-documents/';
const date=load(S+'date.ts'),common=load(S+'create.ts',{'./date':date,'./concrete':load('shared/lab-reviewed-documents/concrete.ts')}),catalog=load(S+'catalog.ts');
const h3={createError:o=>Object.assign(Error(o.message||'HTTP'),o),defineEventHandler:f=>f,getHeader:(e,k)=>e.headers?.[k],readBody:async e=>e.body,getRouterParam:()=> '12',setHeader:()=>{}};
const input={objectId:1,contractId:null,guaranteeLetterNumber:null,incomingDate:'02.02.2026',incomingNumber:'001/26',supplierId:null,contractorId:2,constructionLayerId:null,constructionLayerText:null,mixtureDescription:'B25 W8 П4 F1 50',documentTypeId:3,compositionNumber:'С-1',status:'RECOMMENDED',note:null,reviewerIds:[7],materials:[]};
const event=(body=input)=>({context:{usageActor:{id:7,login:'test'}},headers:{'x-space-rrd':'1'},body});
function fixture(){const writes=[],audits=[],usage=[];const model={findFirst:async()=>({id:1,code:'БСТ'}),count:async a=>a.where.id.in.length};const db={user:model,testObject:model,labReviewCounterparty:model,labReviewDocumentType:model,labReviewedDocument:{findFirst:async()=>({objectId:1,documentTypeId:3}),create:async({data})=>{writes.push(['create',data]);return {id:20,sequenceNumber:11}}},labReviewSequence:{update:async()=>{writes.push(['sequence']);return {lastNumber:11}}},usageEvent:{create:async({data})=>usage.push(data)}};const records=load(V+'records.ts',{'h3':h3,'~~/server/utils/auditLog':{writeAuditEvent:async a=>audits.push(a),buildCreateAuditDelta:a=>a},'~~/server/services/usage-owner':{isStatisticsOwner:()=>false},'~~/server/utils/adCache':{adCache:{}},'~~/shared/lab-reviewed-documents/catalog':catalog,'~~/shared/lab-reviewed-documents/date':date,'~~/shared/lab-reviewed-documents/create':common});return {db,records,writes,audits,usage};}
test('normal creation payload remains compatible; repeat envelope strictly validates ID and fields',()=>{assert.equal(common.parseReviewSubmission(input).previousDocumentId,undefined);assert.equal(common.parseReviewSubmission({previousDocumentId:12,input}).previousDocumentId,12);for(const id of [0,-1,1.2,'12',null,2147483648])assert.throws(()=>common.parseReviewSubmission({previousDocumentId:id,input}));assert.throws(()=>common.parseReviewSubmission({previousDocumentId:12,input,sequenceNumber:9}));assert.throws(()=>common.parseReviewSubmission({previousDocumentId:12,input:{...input,previousDocumentId:2}}));assert.throws(()=>common.parseReviewCreate({...input,previousDocumentId:12}));});
test('BST canonical format is idempotent with explicit method for every grade',()=>{for(const s of ['БСТ B25 W8 П4 F1 50','В25 П4 F2 300 W8','В25 П4 F1 150 W8','В25 П4 F₂500 W8']){const normalized=common.normalizeReviewBst(s);assert.ok(normalized);assert.match(normalized,/F[12] \d+/);assert.equal(common.normalizeReviewBst(normalized),normalized);}for(const s of ['В25 П4 F150 W8','В25 П4 F300 W8','В25 П4 F100 W8','В25 П4 F200 W8'])assert.equal(common.normalizeReviewBst(s),null);});
test('repeat is new document, links previous, allocates new sequence and logs parent; no update of original',async()=>{const f=fixture();let query;f.db.labReviewedDocument.findFirst=async a=>{query=a;return {objectId:1,documentTypeId:3}};const r=await f.records.createReview(event(),f.db,common.parseReviewCreate(input),7,12);assert.deepEqual(query.where,{id:12,archivedAt:null});assert.deepEqual(r,{id:20,sequenceNumber:11,code:'БСТ'});assert.deepEqual(f.writes.map(x=>x[0]),['sequence','create']);assert.equal(f.writes[1][1].previousDocumentId,12);assert.equal(f.writes[1][1].mixtureDescription,'БСТ В25 П4 F1 50 W8');assert.equal(f.audits[0].changes.previousDocumentId,12);assert.equal(f.usage[0].target,'rrd.record.repeat.create');});
test('repeat rejects missing/archived source or mismatched object/type before allocation',async()=>{for(const row of [null,{objectId:2,documentTypeId:3},{objectId:1,documentTypeId:4}]){const f=fixture();f.db.labReviewedDocument.findFirst=async()=>row;await assert.rejects(f.records.createReview(event(),f.db,input,7,12),{statusCode:409});assert.equal(f.writes.length,0);assert.equal(f.audits.length,0);}});
test('repeat is rejected when the session actor differs from the authorized creator',async()=>{
 const f=fixture();await assert.rejects(f.records.createReview(event(),f.db,input,8,12),{statusCode:401});assert.equal(f.writes.length,0)
});
const duplicate=load(V+'duplicates.ts',{'~~/shared/lab-reviewed-documents/date':date,'~~/shared/lab-reviewed-documents/create':common});
test('duplicate check bounded to five recent active candidates, same object and type, exact identifiers',async()=>{let q;const rows=Array.from({length:6},(_,i)=>({id:i+1,sequenceNumber:5,incomingDate:new Date('2026-02-02'),incomingNumber:'001/26',compositionNumber:'С-1',status:'RECOMMENDED',documentType:{code:'БСТ'}}));const r=await duplicate.duplicateCandidates({labReviewedDocument:{findMany:async a=>{q=a;return rows}}},input);assert.equal(q.take,6);assert.equal(q.where.archivedAt,null);assert.deepEqual(q.where.AND[0].OR,[{objectId:{in:[1]}},{additionalObjects:{some:{objectId:{in:[1]}}}}]);assert.equal(q.where.documentTypeId,3);assert.equal(q.where.OR[0].incomingNumber.equals,'001/26');assert.equal(q.where.OR[0].incomingDate.toISOString(),'2026-02-02T00:00:00.000Z');assert.deepEqual(q.where.OR[1].compositionNumber,{equals:'С-1',mode:'insensitive'});assert.equal(q.select.materials,undefined);assert.equal(r.rows.length,5);assert.equal(r.hasMore,true);assert.equal(r.rows[0].incomingDate,'02.02.2026');});
test('blank composition is not a duplicate criterion',async()=>{let q;const r=await duplicate.duplicateCandidates({labReviewedDocument:{findMany:async a=>{q=a;return []}}},{...input,compositionNumber:null});assert.equal(q.where.OR.length,1);assert.deepEqual(r,{rows:[],hasMore:false});});
function api(file,denied){const calls=[],audited=[];let queried=0;const f=fixture();const mocks={'h3':h3,'~~/server/utils/prisma':{prisma:{$transaction:async cb=>cb(f.db)}},'~~/server/services/access-control.service':{requirePermission:async(e,k,a)=>{calls.push(a);if(a===denied)throw h3.createError({statusCode:403});return {userId:7}}},'~~/shared/lab-reviewed-documents/catalog':catalog,'~~/shared/lab-reviewed-documents/create':common,'~~/server/services/lab/reviewed-documents/records':{...f.records,reviewerOptions:()=>assert.fail('unexpected AD query'),readReview:async(e,d,cb,n,target,id)=>{audited.push({target,id});return cb()}},'~~/server/services/lab/reviewed-documents/duplicates':{duplicateCandidates:async()=>{queried++;return {rows:[],hasMore:false}}},'~~/server/services/lab/reviewed-documents/registry':{recordId:Number},'~~/server/services/lab/reviewed-documents/edit':{editSnapshot:async()=>{queried++;return {id:12}}}};return {fn:load(A+file,mocks).default,calls,audited,f,get queried(){return queried}};}
test('repeat form and duplicate check reject partial access before reading',async()=>{for(const p of ['records/[id]/repeat.get.ts','duplicates.post.ts']){const h=api(p,'CREATE');await assert.rejects(h.fn(event()),{statusCode:403});assert.deepEqual(h.calls,['VIEW','CREATE']);assert.equal(h.queried,0);}});
test('repeat form skips roster, audits read, needs no UPDATE permission',async()=>{const h=api('records/[id]/repeat.get.ts','UPDATE');const r=await h.fn(event());assert.equal(r.reviewers,undefined);assert.equal(r.snapshot.id,12);assert.deepEqual(h.calls,['VIEW','CREATE']);assert.deepEqual(h.audited,[{target:'rrd.record.repeat.form',id:12}]);});
test('duplicate request validates body/header/actor; authorized preflight logged',async()=>{const h=api('duplicates.post.ts');await assert.rejects(h.fn({...event(),headers:{}}),{statusCode:403});await assert.rejects(h.fn({...event(),context:{usageActor:{id:9}}}),{statusCode:401});await assert.rejects(h.fn(event({...input,status:'PENDING'})),{statusCode:400});assert.equal(h.queried,0);await h.fn(event());assert.equal(h.queried,1);assert.equal(h.audited[0].target,'rrd.record.duplicates');});
test('POST create routes repeat envelope through actual service',async()=>{const h=api('records.post.ts');const r=await h.fn(event({previousDocumentId:12,input}));assert.equal(r.id,20);assert.equal(h.f.writes[1][1].previousDocumentId,12);assert.equal(h.f.usage[0].target,'rrd.record.repeat.create');});
test('UI resets new review facts and warns before creation, original ID never reused as edit ID',()=>{const s=read('app/components/lab/reviewed-documents/CreateReview.vue');assert.match(s,/if\(props.repeatId\)\{version.value=null;incomingDate.value='';incomingNumber.value='';status.value='';note.value=''/);assert.match(s,/\/duplicates/);assert.match(s,/window.confirm\(`Найдены возможные совпадения/);assert.match(s,/previousDocumentId:props.repeatId,input/);assert.match(read('app/components/lab/reviewed-documents/ReviewWorkspace.vue'),/:repeat-id="repeatId"/);});

test('server saves explicit method and grade separated, rejects missing method before writes',async()=>{for(const method of [1,2])for(const grade of [50,300,500]){const f=fixture();await f.records.createReview(event(),f.db,common.parseReviewCreate({...input,mixtureDescription:`B25 W8 П4 F${method} ${grade}`}),7);assert.equal(f.writes[1][1].mixtureDescription,`БСТ В25 П4 F${method} ${grade} W8`);}const f=fixture();await assert.rejects(f.records.createReview(event(),f.db,common.parseReviewCreate({...input,mixtureDescription:'В25 П4 F300 W8'}),7),{statusCode:400});assert.equal(f.writes.length,0);});

test('new form needs no reviewer list and no cache of department members',async()=>{
 const h=api('form.get.ts')
 const result=await h.fn(event())
 assert.deepEqual(Object.keys(result),['year'])
 assert.deepEqual(h.calls,['VIEW','CREATE'])
 const {reviewerIds,...raw}=input
 assert.deepEqual(common.collectReviewFieldErrors(raw,2026,{autoReviewer:true}),{})
 assert.ok(common.collectReviewFieldErrors(raw,2026).reviewerIds)
 const template=read('app/components/lab/reviewed-documents/CreateReview.vue')
 assert.match(template,/<div v-if="props.editId" [^>]*fieldAttrs\('reviewerIds'\)/)
 assert.ok(template.includes('...(props.editId?{reviewerIds:reviewerIds.value}:{})'))
})
test('duplicate check and creation accept requests with no reviewer field', async()=>{
 const {reviewerIds,...raw}=input
 await api('duplicates.post.ts').fn(event(raw))
 const h=api('records.post.ts')
 await h.fn(event(raw))
 assert.deepEqual(h.f.writes[1][1].reviewers.create,[{userId:7}])
 assert.deepEqual(h.f.audits[0].changes.reviewerIds,[7])
})
test('old clients and repeat submissions cannot set another reviewer',async()=>{
 for(const repeat of [false,true])for(const reviewerIds of [[9,8],[],null]){
  const h=api('records.post.ts')
  const raw={...input,reviewerIds}
  await h.fn(event(repeat?{previousDocumentId:12,input:raw}:raw))
  const row=h.f.writes[1][1]
  assert.deepEqual(row.reviewers.create,[{userId:7}])
  assert.equal(row.createdById,7)
  assert.equal(row.updatedById,7)
  assert.deepEqual(h.f.audits[0].changes.reviewerIds,[7])
 }
})
test('new review with attachments and repeats uses the same trusted session identity',async()=>{
 for(const repeat of [false,true]){
  const f=fixture(), appended=[]
  const raw={...input,reviewerIds:[34]}
  const upload={record:repeat?{previousDocumentId:12,input:raw}:raw}
  const fn=load(A+'records-with-attachments.post.ts',{
   h3,'~~/server/utils/prisma':{prisma:f.db},'~~/shared/lab-reviewed-documents/create':common,
   '~~/server/services/lab/reviewed-documents/records':f.records,
   '~~/server/services/lab/reviewed-documents/edit':{reviewWrite:(db,cb)=>cb(db)},
   '~~/server/services/lab/reviewed-documents/attachments':{
    attachmentAccess:async e=>e.context.usageActor.id,readAttachmentUpload:async()=>upload,
    prepareAttachments:async()=>({files:[],links:[]}),appendAttachments:async(e,tx,id,uid)=>appended.push([id,uid])}
  }).default
  await fn(event())
  assert.deepEqual(appended,[[20,7]])
  assert.deepEqual(f.writes[1][1].reviewers.create,[{userId:7}])
  assert.equal(f.writes[1][1].previousDocumentId,repeat?12:undefined)
  assert.deepEqual(f.audits[0].changes.reviewerIds,[7])
 }
})
