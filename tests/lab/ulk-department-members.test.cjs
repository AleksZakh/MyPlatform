const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
function load(path, mocks={}) {
  const out = ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
  assert.equal(out.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
  const mod={exports:{}};
  new Function('require','module','exports',out.outputText)(n=>Object.hasOwn(mocks,n)?mocks[n]:require(n),mod,mod.exports);
  return mod.exports;
}
const utils=load('server/utils/lab-department-directory.ts');
const guid=n=>`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
const group=(n,cn,groupType)=>({objectGUID:guid(n),cn,sAMAccountName:cn,distinguishedName:`CN=${cn},DC=corp,DC=test`,groupType});
const user=(n,department='УЛК',accountDisabled=false)=>({directoryObjectId:guid(n),fullName:`Сотрудник ${n}`,department,position:'Инженер',accountDisabled});
const additional='Отдел лабораторного контроля';
function fixture(groups, members, departmentUsers, failDepartment=false){
  const calls=[];
  global.useRuntimeConfig=()=>({ad:{baseDN:'OU=Users,DC=corp,DC=test',groupsBaseDN:'OU=Groups,DC=corp,DC=test'}});
  const svc=load('server/services/domain-group-directory.service.ts',{
    'h3':{createError:o=>Object.assign(Error(o.statusMessage||o.message),o)},
    '../utils/lab-department-directory':utils,
    './ad-directory.service':{createAdClient:()=>({find:(q,cb)=>{calls.push(q);if(q.filter.includes('(objectCategory=group)'))cb(null,{groups});else if(q.filter.includes('(department='))failDepartment?cb(Error('LDAP')):cb(null,{users:departmentUsers});else cb(null,{users:members});}}),normalizeDirectoryObjectId:v=>v,normalizeDirectoryUser:v=>v,DIRECTORY_USER_ATTRIBUTES:['objectGUID','department','title'],findDomainUser:async()=>null}
  });
  return {calls,svc};
}
async function withGroups(value, fn){const old=process.env.SPACE_ULK_AD_GROUPS;try{if(value===undefined)delete process.env.SPACE_ULK_AD_GROUPS;else process.env.SPACE_ULK_AD_GROUPS=value;await fn();}finally{if(old===undefined)delete process.env.SPACE_ULK_AD_GROUPS;else process.env.SPACE_ULK_AD_GROUPS=old;}}
test('named OЛК included with explicit regional list; other unspecified groups remain excluded',()=>{assert.equal(utils.isLabGroupName('  ОТДЕЛ лабораторного контроля  ',['рц север']),true);assert.equal(utils.isLabGroupName('ГЛК-Юг',['рц север']),false);assert.equal(utils.isLabAdditionalDepartment('Отдел лабораторного контроля и испытаний'),false);});
test('LDAP union adds exact named distribution group and department, with unique active count',async()=>withGroups('РЦ Север',async()=>{
 const f=fixture([group(1,'РЦ Север',-2147483646),group(2,additional,2)],[user(1),user(2,additional)],[user(2,additional),user(3,additional),user(4,additional,true),user(5,'ОДИС')]);
 const result=await f.svc.listLabDirectoryMembers({});assert.equal(utils.summarizeLabDirectory(result).employeeCount,3);
 assert.ok(f.calls[0].filter.includes(`(cn=${additional})`));assert.ok(f.calls[1].filter.includes(`CN=${additional},DC=corp,DC=test`));assert.ok(f.calls[2].filter.includes(`(department=${additional})`));assert.ok(f.calls.every(q=>q.baseDN==='DC=corp,DC=test'));
}));
test('no group permission expansion: regular search and lookup exclude distribution groups',async()=>{const f=fixture([group(2,additional,2)],[],[]);assert.deepEqual(await f.svc.searchDirectoryGroups({},additional),[]);assert.equal(await f.svc.findDirectoryGroup({},guid(2)),null);});
test('missing explicitly configured regional group still fails rather than reporting incomplete count',async()=>withGroups('РЦ Север',async()=>{const f=fixture([group(2,additional,2)],[],[]);await assert.rejects(f.svc.listLabDirectoryMembers({}),/ULK_AD_GROUPS_NOT_FOUND/);}));
test('failed extra LDAP query invalidates snapshot instead of showing partial count',async()=>withGroups(undefined,async()=>{const f=fixture([group(2,additional,2)],[user(1)],[],true);await assert.rejects(f.svc.listLabDirectoryMembers({}),/AD_GROUP_LOOKUP_FAILED/);}));
