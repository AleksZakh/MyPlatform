const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const file = 'server/utils/lab-department-directory.ts';
const code = ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
assert.equal(code.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
const mod={exports:{}};new Function('module','exports',code.outputText)(mod,mod.exports);
const {summarizeLabDirectory}=mod.exports;
const u=(id,position='Инженер',department='Отдел лабораторного контроля',email=null,accountDisabled=false)=>({directoryObjectId:id,fullName:`ФИО из AD ${id}`,position,department,email,accountDisabled});
test('central OЛК head resolves generic and explicit titles',()=>{
 for(const title of ['Начальник отдела','Руководитель отдела','Начальник отдела лабораторного контроля']) assert.equal(summarizeLabDirectory([u('1',title),u('2','Начальник отдела','ГЛК Юг')]).manager.name,'ФИО из AD 1');
});
test('central ULK head outranks OЛК head; no regional guessing',()=>{
 assert.equal(summarizeLabDirectory([u('1','Начальник отдела'),u('2','Начальник управления','УЛК')]).manager.name,'ФИО из AD 2');
 assert.equal(summarizeLabDirectory([u('1','Начальник отдела','ГЛК Юг')]).manager,null);
});
test('fallback exact prior assignment, full name from active AD member only',()=>{
 const email='k.golubin@avtodor-eng.ru';
 assert.equal(summarizeLabDirectory([u('1','Другая должность','Отдел лабораторного контроля',email)]).manager.name,'ФИО из AD 1');
 assert.equal(summarizeLabDirectory([u('1','Другая должность','ГЛК Юг',email)]).manager,null);
 assert.equal(summarizeLabDirectory([u('1','Другая должность','Отдел лабораторного контроля',email,true)]).manager,null);
 assert.equal(summarizeLabDirectory([u('1','Инженер',undefined,email),u('2','Инженер',undefined,email)]).manager,null);
 assert.equal(summarizeLabDirectory([u('1','Инженер',undefined,'other@corp')]).manager,null);
});
test('ambiguous heads are not replaced by the fallback; explicit configuration requires exact AD match',()=>{
 const members=[u('1','Начальник отдела',undefined,'k.golubin@avtodor-eng.ru'),u('2','Начальник отдела',undefined,'new@corp')];
 assert.equal(summarizeLabDirectory(members).manager,null);
 assert.equal(summarizeLabDirectory(members,'NEW@corp').manager.name,'ФИО из AD 2');
 assert.equal(summarizeLabDirectory(members,'absent@corp').manager,null);
});
test('head resolution preserves unique count',()=>{const p=u('1','Начальник отдела'); assert.equal(summarizeLabDirectory([p,p,u('2'),u('3','Инженер',undefined,null,true)]).employeeCount,2);});
test('RRD heading and tab use requested icon; handbook icons use locally declared collections',()=>{
 const page=fs.readFileSync('app/pages/departments/lab/index.vue','utf8');const workspace=fs.readFileSync('app/components/lab/reviewed-documents/ReviewWorkspace.vue','utf8');const handbook=fs.readFileSync('app/components/lab/handbook.vue','utf8');
 assert.match(page,/icon: 'streamline-freehand-color:office-stamp-document'/);assert.match(workspace,/name="streamline-freehand-color:office-stamp-document"/);
 assert.match(handbook,/label: 'ПЛП',\s*icon: 'lucide:truck'/);assert.match(handbook,/label: 'Материалы',\s*icon: 'streamline-freehand-color:module-building-blocks'/);
 const pkg=JSON.parse(fs.readFileSync('package.json','utf8'));for(const name of ['lucide','streamline-freehand-color'])assert.ok(pkg.devDependencies[`@iconify-json/${name}`]);
 assert.match(handbook,/resource="lab.plps"/);assert.match(handbook,/resource="lab.materials"/);
});
