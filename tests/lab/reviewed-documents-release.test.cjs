const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const read=p=>fs.readFileSync(p,'utf8');
function load(p,mocks={}){const out=ts.transpileModule(read(p),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});assert.deepEqual(out.diagnostics.filter(x=>x.category===ts.DiagnosticCategory.Error),[],p);const m={exports:{}};new Function('require','module','exports',out.outputText)(n=>Object.hasOwn(mocks,n)?mocks[n]:require(n),m,m.exports);return m.exports;}
const catalog=load('shared/lab-reviewed-documents/catalog.ts');const common=load('shared/lab-reviewed-documents/temporary-access.ts',{'./catalog':catalog});const decision=load('shared/utils/access-decision.ts');
const guard=load('server/services/lab/reviewed-documents/permanent-admin-guard.ts',{'../../../../shared/lab-reviewed-documents/temporary-access':common,'../../../../shared/utils/access-decision':decision,'../../access-input':{accessError:(statusCode,code,message)=>{throw Object.assign(Error(message),{statusCode,code})}}});
const R=catalog.REVIEWED_DOCUMENTS_RESOURCE;
test('independent recovery anchor requires all eight active direct grants and no applicable denial; excludes global admin',async()=>{
 const query=[];const db={user:{findMany:async a=>{query.push(a);return [{id:1,login:'root-admin'},{id:2,login:'rrd-admin'},{id:3,login:null}]}}};
 assert.deepEqual(await guard.directRrdAdmins(db,'ROOT-ADMIN'),[2]);const where=query[0].where;
 assert.equal(where.authType,'DOMAIN');assert.equal(where.status,'ACTIVE');assert.equal(where.deletedAt,null);assert.deepEqual(where.directoryObjectId,{not:null});
 assert.equal(where.AND.length,8);for(const [key,action] of common.RRD_ADMIN_ACTIONS){const c=where.AND.find(a=>a.permissions.some.resource.key===key&&a.permissions.some.action===action);assert.ok(c);assert.equal(c.permissions.some.resource.isActive,true);assert.deepEqual(c.permissionDenials.none.action.in,action==='VIEW'?['VIEW']:['VIEW',action]);}
});
test('last independent administrator cannot be revoked; another anchor permits transfer',()=>{
 assert.throws(()=>guard.requireRrdRecoveryAnchor([7],[],false,false),{statusCode:409,code:'RRD_LAST_PERMANENT_ADMIN'});
 assert.doesNotThrow(()=>guard.requireRrdRecoveryAnchor([7,8],[8],false,false));
 assert.doesNotThrow(()=>guard.requireRrdRecoveryAnchor([],[],false,false));
 assert.throws(()=>guard.requireRrdRecoveryAnchor([],[],true,false),{statusCode:409});
 assert.throws(()=>guard.requireRrdRecoveryAnchor([],[],false,true),{statusCode:409});
 assert.doesNotThrow(()=>guard.requireRrdRecoveryAnchor([],[8],true,true));
});
test('full permanent check ignores system administrators and incomplete privileges',()=>{
 const s={subject:{isActive:true,isSystemAdmin:false},data:[...new Set(common.RRD_ADMIN_ACTIONS.map(x=>x[0]))].map(key=>({key,isActive:true,actions:Object.fromEntries(common.RRD_ADMIN_ACTIONS.filter(x=>x[0]===key).map(x=>[x[1],{effectiveGranted:true}]))}))};
 assert.equal(guard.fullPermanentRrd(s),true);s.subject.isSystemAdmin=true;assert.equal(guard.fullPermanentRrd(s),false);s.subject.isSystemAdmin=false;s.data[0].actions.DELETE.effectiveGranted=false;assert.equal(guard.fullPermanentRrd(s),false);
});
test('general department templates do not assign any RRD resource, even if catalog type drifts',()=>{
 const types=load('shared/types/access-management.ts');const policy=load('shared/access/live-policy.ts',{'../types/access-management':types,'../lab-reviewed-documents/catalog':catalog});
 const rights={view:true,create:true,update:true,delete:true,restore:true,manage:true};
 for(const key of [R,R+'.audit',R+'.dictionaries',R+'.future'])for(const a of ['VIEW','CREATE','UPDATE','DELETE'])assert.equal(policy.desiredPermission({key,type:'TABLE'},a,rights),null);
 assert.equal(policy.desiredPermission({key:'lab.materials',type:'TABLE'},'UPDATE',rights),true);assert.equal(policy.isRrdResource('lab.reviewed-documents-other'),false);
});
test('RRD guard executes within serializable central assignment; audit and usage are atomic',()=>{
 const s=read('server/services/access-management.service.ts');assert.ok(s.indexOf('await directRrdAdmins(tx')<s.indexOf('await tx.userPermission.deleteMany'));assert.ok(s.lastIndexOf('await directRrdAdmins(tx')>s.indexOf('await tx.userPermission.deleteMany'));assert.ok(s.indexOf('requireRrdRecoveryAnchor(beforeRrdAdmins')<s.indexOf('await tx.usageEvent.create'));assert.match(s,/isolationLevel: Prisma.TransactionIsolationLevel.Serializable/);assert.match(s,/!isStatisticsOwner\(actor.user\)/);assert.match(read('shared/usage.ts'),/rrd.access.permanent.change/);
 const dept=read('server/services/department-access.ts');assert.match(dept,/s.denied.filter\(d=>rrdIds.has/);assert.match(dept,/r.isActive&&!isRrdResource\(r.key\)/);assert.match(dept,/resources.filter\(r=>!isRrdResource\(r.key\)\)/);assert.match(dept,/p.denialsAfter.filter\(d=>ids.includes\(d.resourceId\)\)/);
 for(const p of ['server/services/access-management.service.ts','server/services/department-access.ts','shared/access/live-policy.ts']){const d=ts.transpileModule(read(p),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022},reportDiagnostics:true}).diagnostics;assert.deepEqual(d.filter(x=>x.category===ts.DiagnosticCategory.Error),[],p);}
});
