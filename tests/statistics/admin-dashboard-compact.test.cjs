// Tests actual shared logic, compiled server handler with isolated dependencies,
// and the real composable with a deterministic test scheduler (no production DB).
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');
const root=path.resolve(__dirname,'../..');
function compile(rel,imports={},globals={}){
 const filename=path.join(root,rel);
 let code=fs.readFileSync(filename,'utf8');
 if(rel.endsWith('.vue'))code=code.match(/<script setup[^>]*>([\s\S]*?)<\/script>/)[1];
 const result=ts.transpileModule(code,{fileName:rel+'.ts',reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
 const errors=(result.diagnostics||[]).filter(d=>d.category===ts.DiagnosticCategory.Error);
 assert.deepEqual(errors.map(d=>ts.flattenDiagnosticMessageText(d.messageText,'\n')),[],rel);
 const mod={exports:{}};
 vm.runInThisContext('(function(require,module,exports,globals){'+Object.keys(globals).map(key=>`const ${key}=globals.${key};`).join('\n')+'\n'+result.outputText+'\n})',{filename})(id=>{if(!Object.hasOwn(imports,id))throw Error('Unexpected import '+id);return imports[id]},mod,mod.exports,globals);
 return mod.exports;
}
const util=compile('shared/utils/admin-dashboard-period.ts');
const {dashboardPeriodDays, dashboardActivityWindow, dashboardFillActivityDates, dashboardChartPeak, dashboardChartPoints}=util;
test('periods accept only 7 or 30',()=>{for(const value of [1,90,0,'07','7.0',[],['7'],undefined,null])assert.equal(dashboardPeriodDays(value),null);assert.equal(dashboardPeriodDays('7'),7);assert.equal(dashboardPeriodDays(30),30)});
test('seven Moscow days at midnight',()=>{const w=dashboardActivityWindow(7,new Date('2026-12-07T21:00:00Z'));assert.equal(w.since.toISOString(),'2026-12-01T21:00:00.000Z');assert.equal(w.dates.length,7);assert.equal(w.dates[0],'02.12.2026');assert.equal(w.dates.at(-1),'08.12.2026')});
test('30 days across year boundary',()=>{const w=dashboardActivityWindow(30,new Date('2027-01-03T18:00:00Z'));assert.equal(w.dates[0],'05.12.2026');assert.equal(w.dates.at(-1),'03.01.2027');assert.equal(w.dates.length,30)});
test('30 days include leap day',()=>{const w=dashboardActivityWindow(30,new Date('2028-03-01T10:00:00Z'));assert.ok(w.dates.includes('29.02.2028'));assert.equal(w.dates[0],'01.02.2028')});
test('gap filling and chronological order',()=>{const dates=['01.12.2026','02.12.2026','03.12.2026'];assert.deepEqual(dashboardFillActivityDates(dates,[{day:dates[2],events:12,users:4},{day:'30.11.2026',events:99,users:1}]),[{day:dates[0],events:0,users:0},{day:dates[1],events:0,users:0},{day:dates[2],events:12,users:4}])});
test('both chart modes share integer scale; empty days and peak are well-defined',()=>{assert.equal(dashboardChartPeak([]),4);const rows=[{events:0},{events:4},{events:3}];assert.equal(dashboardChartPeak(rows),4);assert.equal(dashboardChartPeak([{events:209}]),212);const points=dashboardChartPoints(rows,4).split(' ').map(p=>p.split(',').map(Number));assert.equal(points[0][1],160);assert.equal(points[1][1],0);assert.equal(points[2][1],40);assert.equal(points[1][0],500)});
function mockEndpoint(owner=true){
 let calls=[], sqlCalls=[], headers={};
 const queryRaw=async(strings,...values)=>{sqlCalls.push({text:strings.join('?'),values});return strings.join('').includes('AS day')?[{day:dashboardActivityWindow(7).dates.at(-1),events:6n,users:2n}]:[{events:6n,users:2n,logins:1n,denied:0n}]};
 const h=compile('server/api/admin/statistics/index.get.ts',{
  '../../../services/usage-owner':{isStatisticsOwner:()=>owner,statisticsOwnerWhere:{owner:true}},
  '@prisma/client':{Prisma:{sql:(strings,...values)=>({text:strings.join('?'),values}),join:values=>values,TransactionIsolationLevel:{RepeatableRead:'RepeatableRead'}}},
  'h3':{defineEventHandler:fn=>fn,getQuery:e=>e.query,createError:opts=>Object.assign(Error(opts.message),opts),setHeader:(e,k,v)=>headers[k]=v},
  '../../../utils/prisma':{prisma:{user:{findMany:async()=>{calls.push('owner');return [{id:42}]}},$transaction:async(fn,options)=>{calls.push(options.isolationLevel);return fn({$queryRaw:queryRaw})}}},
  '../../../services/access-control.service':{getAccessActor:async()=>({user:{id:7}})},
  '../../../services/usage-denied':{deniedHealth:()=>({})},'../../../services/usage':{usageHealth:()=>({enabled:true,dropped:0,lastErrorAt:null,retentionDays:90})},
  '../../../../shared/usage':{USAGE_KINDS:{},usageTargetLabel:()=>''},'../../../../shared/utils/admin-dashboard-period':util,
 }).default;
 return {call:(query,context={})=>h({query,context}),calls,sqlCalls,headers};
}
test('dashboard aggregation keeps owner exclusion and returns only requested summary',async()=>{const m=mockEndpoint();const r=await m.call({scope:'dashboard',days:'30'});assert.equal(r.daily.length,30);assert.equal(r.period.days,30);assert.equal(r.summary.events,6);assert.equal(r.daily.reduce((n,d)=>n+d.events,0),6);assert.ok(!Object.hasOwn(r,'items'));assert.equal(m.headers['Cache-Control'],'private, no-store');assert.deepEqual(m.calls,['owner','RepeatableRead']);for(const q of m.sqlCalls)assert.deepEqual(q.values[0].values[2],[42,7])});
test('unauthorized and revoked sessions cannot query dashboard',async()=>{let m=mockEndpoint(false);await assert.rejects(m.call({scope:'dashboard',days:7}),{statusCode:403});assert.equal(m.sqlCalls.length,0);m=mockEndpoint();await assert.rejects(m.call({scope:'dashboard',days:7},{externalSessionRevoked:true}),{statusCode:401});assert.deepEqual(m.calls,[])});
test('dashboard rejects unsupported range and filtered scope',async()=>{const m=mockEndpoint();for(const q of [{days:'90'},{days:['7']},{days:'7',actorId:'12'},{days:'30',kind:'LOGIN'}])await assert.rejects(m.call({scope:'dashboard',...q}),{statusCode:400});assert.equal(m.sqlCalls.length,0)});
function fakeClient(tools){
 let mounted=[],unmounted=[],watches=[],requests=[];
 const ref=value=>({value});const computed=fn=>({get value(){return fn()}});
 const nav=ref({tools:tools.map(to=>({to}))}),user=ref({id:42}),loggedIn=ref(true);
 const $fetch=(url,opts)=>new Promise((resolve,reject)=>{requests.push({url,opts,resolve,reject})});
 const {useAdminDashboard}=compile('app/composables/useAdminDashboard.ts',{vue:{ref,computed,watch:(sources,fn)=>watches.push({sources,fn}),onMounted:fn=>mounted.push(fn),onBeforeUnmount:fn=>unmounted.push(fn)}},{$fetch,useUserSession:()=>({user,loggedIn})});
 const result=useAdminDashboard(nav);mounted.forEach(fn=>fn());
 return {result,requests,nav,user,loggedIn,changePeriod:days=>{result.setDays(days);watches[0].fn()},changeNav:()=>watches[1].fn(),unmount:()=>unmounted.forEach(fn=>fn())};
}
const tick=()=>new Promise(r=>setImmediate(r));
const response=days=>({period:{days},daily:Array.from({length:days},()=>({events:1})),summary:{events:days}});
test('period switch fetches only statistics and rejects stale responses',async()=>{const c=fakeClient(['/admin/statistics','/admin/users','/admin/audit-log']);assert.equal(c.requests.length,3);const week=c.requests.find(r=>r.url.endsWith('/statistics'));assert.equal(week.opts.query.days,7);c.changePeriod(30);assert.equal(c.requests.length,4);const month=c.requests.at(-1);assert.equal(month.opts.query.days,30);assert.ok(week.opts.signal.aborted);month.resolve(response(30));await tick();week.resolve(response(7));await tick();assert.equal(c.result.activity.value.period.days,30);assert.equal(c.result.activityLoading.value,false);c.unmount()});
test('restricted user never fetches statistics or audit',()=>{const c=fakeClient(['/admin/users']);assert.deepEqual(c.requests.map(r=>r.url),['/api/admin/dashboard']);c.changePeriod(30);assert.equal(c.requests.length,1);c.unmount()});
test('revocation during request discards activity',async()=>{const c=fakeClient(['/admin/statistics']);const old=c.requests[0];c.nav.value={tools:[{to:'/admin/users'}]};c.changeNav();old.resolve(response(7));await tick();assert.equal(c.result.activity.value,null);assert.ok(old.opts.signal.aborted);c.unmount()});
test('mismatched backend period is not shown',async()=>{const c=fakeClient(['/admin/statistics']);c.requests[0].resolve(response(30));await tick();assert.equal(c.result.activity.value,null);assert.ok(c.result.activityError.value);c.unmount()});
test('switching chart mode is local and existing report CSS is not replaced',()=>{const s=fs.readFileSync(path.join(root,'app/components/admin/AdminDashboard.vue'),'utf8');assert.match(s,/@click="chartMode='line'"/);assert.match(s,/@click="chartMode='bar'"/);assert.match(s,/@click="emit\('period',30\)"/);assert.match(s,/<style src="~\/assets\/css\/admin-dashboard.css">/);const chart=fs.readFileSync(path.join(root,'app/components/admin/AdminActivityChart.vue'),'utf8');assert.match(chart,/<polyline :points="points"/);assert.match(chart,/v-if="mode==='bar'"/)});
