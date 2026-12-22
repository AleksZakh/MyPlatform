const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const read=p=>fs.readFileSync(p,'utf8');
const h3={createError:o=>Object.assign(Error(o.message||'HTTP'),o),defineEventHandler:f=>f,getQuery:e=>e.query||{},getRouterParam:(e,k)=>e.params?.[k],getHeader:(e,k)=>e.headers?.[k],setHeader:()=>{}};
function compile(src,file){const r=ts.transpileModule(src,{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});assert.deepEqual(r.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).map(d=>d.messageText),[],file);return r.outputText;}
function load(p,mocks={}){const m={exports:{}};new Function('require','module','exports',compile(read(p),p))(name=>Object.hasOwn(mocks,name)?mocks[name]:require(name),m,m.exports);return m.exports;}
const shared=load('shared/lab-reviewed-documents/registry.ts'),date=load('shared/lab-reviewed-documents/date.ts'),catalog=load('shared/lab-reviewed-documents/catalog.ts');
const reg=load('server/services/lab/reviewed-documents/registry.ts',{'h3':h3,'~~/shared/lab-reviewed-documents/date':date,'~~/shared/lab-reviewed-documents/registry':shared});
const query=reg.registryQuery;
test('defaults, bounds and archived exclusion',()=>{assert.deepEqual(query({},false),{page:1,pageSize:25,where:{archivedAt:null},orderBy:[{createdAt:'desc'},{id:'desc'}],filtered:false});assert.equal(query({page:'2',pageSize:'50'},false).page,2);for(const q of [{page:'0'},{page:'100001'},{pageSize:'100'},{page:['1']},{page:'1.5'}])assert.throws(()=>query(q,true),{statusCode:400});});
test('date ranges are inclusive UTC calendar dates; rejects impossible and reversed dates',()=>{const r=query({dateFrom:'01.12.2026',dateTo:'2026-12-31'},false);assert.deepEqual(r.where.AND,[{incomingDate:{gte:new Date('2026-12-01'),lte:new Date('2026-12-31')}}]);for(const q of [{dateFrom:'31.02.2026'},{dateTo:'12/12'},{dateFrom:'2026-12-31',dateTo:'2026-12-01'}])assert.throws(()=>query(q,false),{statusCode:400});});
test('filter status and text are combined with AND',()=>{assert.deepEqual(query({status:'RECOMMENDED',object:'М-4',incomingNumber:'0001'},false).where.AND,[{status:'RECOMMENDED'},{OR:[{object:{name:{contains:'М-4',mode:'insensitive'}}},{additionalObjects:{some:{object:{name:{contains:'М-4',mode:'insensitive'}}}}}]},{incomingNumber:{contains:'0001',mode:'insensitive'}}]);assert.throws(()=>query({status:'PENDING'},true),{statusCode:400});});
test('material and manufacturer filter match the same component',()=>{assert.deepEqual(query({materials:'цемент',manufacturers:'завод'},true).where.AND,[{materials:{some:{material:{name:{contains:'цемент',mode:'insensitive'}},manufacturer:{name:{contains:'завод',mode:'insensitive'}}}}}]);});
test('partial view never searches hidden materials, even via forged filters or sort',()=>{const r=query({search:'цемент'},false);assert.doesNotMatch(JSON.stringify(r.where),/"materials"|"manufacturer"/);assert.match(JSON.stringify(query({search:'цемент'},true).where),/"materials"/);for(const q of [{materials:'цемент'},{manufacturers:'завод'}])assert.throws(()=>query(q,false),{statusCode:403});assert.throws(()=>query({sort:'materials'},false),{statusCode:400});});
test('search supports numeric ID, combined type number and full date',()=>{const conditions=s=>query({search:s},false).where.AND[0].OR;assert.ok(conditions('13').some(x=>x.id===13));assert.ok(conditions('2 БСТ').some(x=>x.sequenceNumber===2&&x.documentType.code.contains==='БСТ'));assert.ok(conditions('02.02.2026').some(x=>x.incomingDate instanceof Date&&x.incomingDate.toISOString().startsWith('2026-02-02')));});
test('sort is allowlisted with stable ID tie-breaker',()=>{assert.deepEqual(query({sort:'object',dir:'asc'},false).orderBy,[{object:{name:'asc'}},{id:'desc'}]);assert.deepEqual(query({sort:'code',dir:'desc'},false).orderBy,[{documentType:{code:'desc'}},{sequenceNumber:'desc'},{id:'desc'}]);for(const q of [{sort:'createdBy'},{sort:'__proto__'},{dir:'xyz'},{sort:'reviewers'}])assert.throws(()=>query(q,true),{statusCode:400});});
test('bad and oversized queries reject',()=>{for(const q of [{search:['a','b']},{search:'x'.repeat(201)},{object:'a\0b'},{dateFrom:['2026-01-01']}])assert.throws(()=>query(q,true),{statusCode:400});});
test('layout drops ID, unknown and restricted columns, deduplicates and clamps widths',()=>{
 const l=shared.normalizeRegistryLayout([{key:'materials',width:100,visible:true},{key:'id',width:1,visible:true},{key:'object',width:10000,visible:false},{key:'object',width:50,visible:true},{key:'note',width:1},{key:'bad',width:1}],false);
 assert.deepEqual(l[0],{key:'object',width:800,visible:false});
 assert.equal(l[1].width,60);
 assert.equal(l.filter(c=>c.key==='object').length,1);
 assert.ok(!l.some(c=>['id','materials','manufacturers','bad'].includes(c.key)));
 assert.equal(shared.normalizeRegistryLayout(null,true).length,15);
});
test('projection excludes system metadata and restricted children unless allowed',()=>{const p=reg.registrySelect(false);assert.equal(p.materials,false);assert.equal(p._count,false);assert.equal(reg.registrySelect(true)._count.select.attachments,true);for(const k of ['createdById','createdAt','updatedById','version','archivedAt'])assert.equal(p[k],undefined);assert.equal(reg.registrySelect(true).materials.select.manufacturer.select.name,true);assert.equal(reg.registryRow({incomingDate:new Date('2026-02-02')}).incomingDate,'2026-02-02');});
function handler(file,{allowed=true,view=true,row=null}={}){const calls=[],audits=[];const db={labReviewedDocument:{findMany:async a=>{calls.push(['list',a]);return row?[row]:[]},count:async a=>{calls.push(['count',a]);return row?1:0},findFirst:async a=>{calls.push(['detail',a]);return row}}};const fn=load('server/api/lab/reviewed-documents/'+file+'.ts',{'h3':h3,'~~/server/utils/prisma':{prisma:db},'~~/server/services/access-control.service':{requirePermission:async(e,r,a)=>{if(a==='VIEW'&&!view||a==='CREATE'&&!allowed)throw h3.createError({statusCode:403});return {userId:7}}},'~~/shared/lab-reviewed-documents/catalog':catalog,'~~/server/services/lab/reviewed-documents/registry':reg,'~~/server/services/lab/reviewed-documents/records':{readReview:async(e,d,read,note,target,id)=>{const value=await read();audits.push({note,target,id});return value}}}).default;return {fn,calls,audits};}
const e=(extra={})=>({context:{},...extra});
test('list uses exact same filter in count and query, pagination on server, audited filter',async()=>{const f=handler('records.get',{allowed:false});const r=await f.fn(e({query:{page:'2',pageSize:'10',search:'М-4'}}));assert.equal(r.actorId,7);assert.equal(r.fullView,false);assert.equal(f.calls[0][1].skip,10);assert.equal(f.calls[0][1].take,10);assert.deepEqual(f.calls[0][1].where,f.calls[1][1].where);assert.equal(f.calls[0][1].select.materials,false);assert.equal(f.audits[0].target,'rrd.record.filter');});
test('no DB reads on access denial or restricted filter',async()=>{for(const [options,params] of [[{view:false},{}],[{allowed:false},{query:{materials:'x'}}]]){const f=handler('records.get',options);await assert.rejects(f.fn(e(params)),{statusCode:403});assert.equal(f.calls.length,0);assert.equal(f.audits.length,0);}});
test('detail is read afresh, same restricted projection, archives excluded and entity audited',async()=>{const f=handler('records/[id].get',{allowed:false,row:{id:42,incomingDate:new Date('2026-12-11')}});const r=await f.fn(e({params:{id:'42'}}));assert.equal(r.row.incomingDate,'2026-12-11');assert.deepEqual(f.calls[0][1].where,{id:42,archivedAt:null});assert.equal(f.calls[0][1].select.materials,false);assert.deepEqual(f.audits,[{note:'Просмотр карточки РРД № 42',target:'rrd.record.detail',id:42}]);});
test('detail validates id and hides missing or archived record',async()=>{const f=handler('records/[id].get');for(const id of ['-1','0','2147483648','abc'])await assert.rejects(f.fn(e({params:{id}})),{statusCode:400});assert.equal(f.calls.length,0);await assert.rejects(f.fn(e({params:{id:'1'}})),{statusCode:404});assert.equal(f.audits.length,0);});
test('layout event requires VIEW and explicit same-origin header',async()=>{const f=handler('layout.post');await assert.rejects(f.fn(e()),{statusCode:403});assert.equal(f.audits.length,0);assert.deepEqual(await f.fn(e({headers:{'x-space-rrd':'1'}})),{ok:true});assert.equal(f.audits[0].target,'rrd.record.layout');const denied=handler('layout.post',{view:false});await assert.rejects(denied.fn(e({headers:{'x-space-rrd':'1'}})),{statusCode:403});});
test('Vue script syntax and essential controls are present; no change to creation dialog',()=>{for(const path of ['ReviewWorkspace','ReviewDetails']){const s=read(`app/components/lab/reviewed-documents/${path}.vue`);compile(s.match(/<script setup[^>]*>([\s\S]*?)<\/script>/)[1],path+'.ts');assert.match(s,/UModal/);}const s=read('app/components/lab/reviewed-documents/ReviewWorkspace.vue');assert.match(s,/registry\.v1\.\$\{actorId\}/);assert.match(s,/retry:0/);assert.match(s,/10,25,50/);assert.match(s,/aria-sort/);});

test('BST typography shows method as subscript without modifying other types or guessing old compact values',()=>{assert.equal(shared.displayRegistryMixture('БСТ','В25 П4 F1 300 W8'),'В25 П4 F₁ 300 W8');assert.equal(shared.displayRegistryMixture('БСТ','В25 П4 F2 500 W8'),'В25 П4 F₂ 500 W8');assert.equal(shared.displayRegistryMixture('БСТ','В25 П4 F1300 W8'),'В25 П4 F1300 W8');assert.equal(shared.displayRegistryMixture('ТК','F1 300'),'F1 300');assert.equal(shared.displayRegistryMixture('БСТ',null),'—');for(const p of ['ReviewWorkspace.vue','ReviewDetails.vue'])assert.match(read('app/components/lab/reviewed-documents/'+p),/displayRegistryMixture\(r.documentType.code,r.mixtureDescription\)/);});
test('copied subscript in mixture filter and global search can match canonical text',()=>{const f=query({mixture:'F₁ 300'},false).where.AND[0];assert.deepEqual(f.OR,[{mixtureDescription:{contains:'F₁ 300',mode:'insensitive'}},{documentType:{code:'БСТ'},mixtureDescription:{contains:'F1 300',mode:'insensitive'}}]);assert.match(JSON.stringify(query({search:'F₂ 500'},false).where),/F2 500/);});

test('author and creation date only projected and displayed for full administrators',()=>{for(const [full,admin] of [[false,false],[true,false],[false,true]]){assert.equal(reg.registrySelect(full,admin).createdBy,undefined);assert.equal(reg.registrySelect(full,admin).createdAt,undefined);assert.ok(!shared.normalizeRegistryLayout([{key:'author',width:100,visible:true}],full,admin).some(c=>['author','createdAt'].includes(c.key)));}assert.equal(reg.registrySelect(true,true).createdBy.select.fullName,true);assert.equal(reg.registrySelect(true,true).createdAt,true);assert.ok(shared.normalizeRegistryLayout(null,true,true).some(c=>c.key==='createdAt'));assert.equal(shared.formatRegistryCreatedAt('2026-12-14T21:00:00Z'),'15.12.2026 00:00:00');});
test('newest creation first on every page and in both access modes, independent of date of letter',()=>{
 for (const full of [false,true]){
  const params={page:'2',pageSize:'10',sort:'createdAt',dir:'desc'};
  const q=query(params,full);
  assert.deepEqual(q.orderBy,[{createdAt:'desc'},{id:'desc'}]);
  assert.equal(q.filtered,false);
  assert.deepEqual(query({sort:'incomingDate',dir:'desc'},full).orderBy,[{incomingDate:'desc'},{id:'desc'}]);
  assert.deepEqual(query({sort:'createdAt',dir:'asc'},full).orderBy,[{createdAt:'asc'},{id:'desc'}]);
  assert.deepEqual(query({sort:'id',dir:'asc'},full).orderBy,[{id:'asc'}]);
  assert.equal(reg.registrySelect(full,false).createdAt,undefined);
 }
});
test('migrate stored material/manufacturer settings without changing filters or the Excel schema',()=>{
 const legacy=[{key:'id'},{key:'object',width:220},{key:'materials',width:181,visible:false},{key:'code'},{key:'manufacturers',width:244,visible:true}];
 const l=shared.normalizeRegistryLayout(legacy,true);
 assert.deepEqual(l.slice(0,3).map(c=>c.key),['object','code','materials']);
 assert.deepEqual(l[2],{key:'materials',width:244,visible:true});
 assert.deepEqual(shared.normalizeRegistryLayout(l,true),l);
 legacy[4].visible=false;
 assert.deepEqual(shared.normalizeRegistryLayout(legacy,true)[1],{key:'materials',width:181,visible:false});
 legacy[2].visible=legacy[4].visible=true;
 assert.deepEqual(shared.normalizeRegistryLayout(legacy,true)[1],{key:'materials',width:181,visible:true});
 for(const k of ['materials','manufacturers']){
   assert.ok(shared.registryChoiceFields.includes(k));
   assert.ok(shared.availableRegistryColumns(true).some(c=>c.key===k));
 }
 const onlyId=shared.availableRegistryColumns(true).map(c=>({key:c.key,visible:c.key==='id'}));
 assert.deepEqual(shared.normalizeRegistryLayout(onlyId,true).filter(c=>c.visible).map(c=>c.key),['code']);
});
test('material count ignores empty and manufacturer-only lines and keeps original pairs',()=>{
 const a={position:1,material:{name:'Песок'},manufacturer:{name:'Карьер'}},b={position:2,material:null,manufacturer:{name:'Завод'}};
 const c={position:4,material:{name:'Цемент'},manufacturer:null};
 const r=shared.registryComponents({materials:[a,b,{position:3,material:null,manufacturer:null},c]});
 assert.equal(r.count,2);
 assert.deepEqual(r.entries,[a,b,c]);
 assert.equal(shared.registryComponents({materials:[b]}).count,0);
 assert.equal(shared.registryComponents({materials:Array(17).fill(a)}).count,17);
 assert.deepEqual(shared.registryComponents({}),{entries:[],count:0});
});
test('direct header drag preserves hidden slots and rejects duplicates, stale keys or missing columns',()=>{
 const l=shared.normalizeRegistryLayout([{key:'object',width:230},{key:'supplier',visible:false},{key:'layer',width:128}],true);
 const ids=l.filter(c=>c.visible).map(c=>c.key);
 const keys=[ids[1],ids[0],...ids.slice(2)];
 const n=shared.reorderVisibleRegistryColumns(l,keys);
 assert.deepEqual(n.filter(c=>c.visible).map(c=>c.key),keys);
 assert.deepEqual(n.slice(0,3),[l[2],l[1],l[0]]);
 assert.deepEqual(shared.normalizeRegistryLayout(JSON.parse(JSON.stringify(n)),true),n);
 for(const invalid of [ids.slice(1),[ids[1],...ids.slice(1)],['id',...ids.slice(1)],['supplier',...ids.slice(1)]]){
  assert.equal(shared.reorderVisibleRegistryColumns(l,invalid),l);
 }
});
test('registry header drag, hints, code and fallback card actions are wired to the table',()=>{
 const dir='app/components/lab/reviewed-documents/';
 const ui=read(dir+'ReviewWorkspace.vue'),hint=read(dir+'RegistryHint.vue');
 assert.match(ui,/<Draggable tag="tr" item-key="key"/);
 assert.match(ui,/moveHeaders/);
 assert.match(ui,/Материалы и производители/);
 assert.match(ui,/!hasCode&&index===0/);
 assert.match(ui,/@dblclick="openDetail\(r.id\)"/);
 assert.match(ui,/rrd-table text-sm/);
 assert.match(ui,/text-xs font-medium text-gray-500 uppercase tracking-wider/);
 assert.match(hint,/<UTooltip/);
 assert.match(hint,/text-overflow:ellipsis/);
 assert.match(hint,/cursor:help/);
 assert.match(hint,/>Материал<.*>Производитель</);
});
