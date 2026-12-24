const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const base = 'app/components/lab/';
const read = p => fs.readFileSync(p, 'utf8');
const handbook = read(base+'handbook.vue');
const dict = read(base+'reviewed-documents/Dictionaries.vue');
const slide = read(base+'HandbookSlidePanel.vue');
const script = source => source.match(/<script setup[^>]*>([\s\S]*?)<\/script>/)[1];
function compile(source, fileName) {
  const r = ts.transpileModule(source, {fileName, compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
  assert.deepEqual(r.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).map(d=>d.messageText),[],fileName);
  return r.outputText;
}
function loadTs(path) {
  const m={exports:{}};
  new Function('require','module','exports',compile(read(path),path))(require,m,m.exports);
  return m.exports;
}
const common=loadTs('shared/lab-reviewed-documents/dictionaries.ts');
const catalog=loadTs('shared/lab-reviewed-documents/catalog.ts');
function fixture(section, allowed=true) {
  const calls=[], mounted=[], unmounted=[];
  const ref=value=>({value});
  const computed=fn=>({get value(){return fn()}});
  const mocks={'./reviewFeedback':{useReviewFeedback:()=>({notices:()=>{},errors:()=>{}})},'vue':{ref,computed,onMounted:fn=>mounted.push(fn),onBeforeUnmount:fn=>unmounted.push(fn),watch:()=>{}},'./Relations.vue':{},'../HandbookSlidePanel.vue':{},'~~/shared/lab-reviewed-documents/dictionaries':common,'~~/shared/lab-reviewed-documents/catalog':catalog};
  const fetch=async (url,opts)=>{calls.push({url,opts});if(url==='/api/access/check')return {allowed};if(url.endsWith('/similar'))return {rows:[],limited:false};if(opts.method==='POST')return {success:true};return {rows:[],total:0};};
  const code=compile(script(dict),'Dictionaries.vue.ts');
  const state=new Function('require','exports','defineProps','$fetch',code+'\nreturn {kind,title,relationsMode,canCreate,canUpdate,permissionsReady,open,reset,form,editing,save};')(n=>mocks[n],{},()=>({section}),fetch);
  return {state,calls,mount:()=>Promise.all(mounted.map(f=>f())),unmount:()=>unmounted.forEach(f=>f())};
}
test('seven handbook entries share organization and object cards without altering other access gates',()=>{
  for(const key of ['plp','materials','contracts','layers','types']){
    assert.match(handbook,new RegExp(`slot: '${key}', value: '${key}'`));
    assert.match(handbook,new RegExp(`<template #${key}>\\s*<ResourceGate v-if="activeTab === '${key}'"`));
  }
  for(const key of ['objects','organizations']){
    assert.equal(handbook.split(`slot: '${key}'`).length,2);
    assert.ok(handbook.includes(`<SharedHandbookSection v-if="activeTab === '${key}'" section="${key}"`));
  }
  assert.doesNotMatch(handbook,/slot: '(relations|counterparties|manufacturers)'/);
  const shared=read(base+'reviewed-documents/SharedHandbookSection.vue')
  assert.match(shared,/allowed\(RRD,'CREATE'\)/);
  assert.match(shared,/lab && review/);
  assert.match(shared,/allowed\(DICT\)/);
  assert.match(shared,/lab.test-objects/);
  assert.match(shared,/lab.manufacturers/);
  assert.match(read(base+'ObjectsForm.vue'),/fixed-object="\{id:selectedObject.id/);
  assert.match(read(base+'reviewed-documents\/ObjectCard.vue'),/v-if="!fixedObject"/);
});
test('sidebar uses bounded width, wrapping labels and no horizontal scrollbar',()=>{
  assert.match(handbook,/width: 210px/);assert.match(handbook,/flex: 0 0 210px/);
  assert.match(handbook,/overflow-x: hidden/);assert.match(handbook,/overflow-y: auto/);assert.match(handbook,/max-width: none/);assert.match(handbook,/overflow-wrap: anywhere/);
  assert.match(handbook,/flex-direction: row/);assert.match(handbook,/min-w-0 min-h-0 flex-1/);
});
test('shared slide panel collapses, scrolls tall forms and honors reduced motion',()=>{
  assert.match(slide,/<Transition name="handbook-slide">/);assert.match(slide,/v-if="open"/);
  assert.match(slide,/grid-template-rows: 0fr/);assert.match(slide,/grid-template-rows: 1fr/);
  assert.match(slide,/max-height: 42vh/);assert.match(slide,/prefers-reduced-motion: reduce/);
});
test('legacy add/edit forms collapse by default, open on edit, and close on reset',()=>{
  for(const file of ['PlpForm.vue','MaterialsForm.vue','ManufacturersForm.vue']){
    const s=read(base+file);
    assert.match(s,/const formOpen = ref\(false\)/);assert.match(s,/v-if="!formOpen"/);
    assert.match(s,/<HandbookSlidePanel :open="formOpen">/);assert.match(s,/isEditing.value = true;\s*formOpen.value = true;/);assert.match(s,/isEditing.value = false;\s*formOpen.value = false;/);
    assert.match(s,/grid-cols-1 md:grid-cols-2/);assert.match(s,/flex-1 min-h-0/);assert.match(s,/@click="cancelEdit"/);
  }
});
test('RRD forms have broad responsive inputs, compact table and fixed footer',()=>{
  assert.match(dict,/<HandbookSlidePanel :open="editing">/);assert.match(dict,/<HandbookSlidePanel :open="!!linkContract">/);
  assert.match(dict,/\.dict-primary-fields input, \.dict-lookup input, \.dict-lookup select \{ width:100%/);
  assert.match(dict,/\.dict-scroll \{ flex:1; min-height:80px/);assert.match(dict,/\.rrd-dictionaries footer \{ flex:none/);
  assert.match(dict,/ReviewSelect v-model="pageSize"/);assert.match(dict,/\[10,25,50\]/);assert.match(dict,/<fieldset :disabled="saving"/);
});
test('each RRD page loads only its own dictionary and retains access checks',async()=>{
  for(const section of common.dictionaryKinds){const f=fixture(section);await f.mount();assert.equal(f.state.kind.value,section);assert.equal(f.state.relationsMode.value,false);assert.deepEqual(f.calls.map(c=>c.opts.query?.action||c.opts.query?.kind),['CREATE','UPDATE',section]);assert.ok(f.state.canCreate.value&&f.state.canUpdate.value);}
});
test('relations page does not load unrelated contracts or grant write rights',async()=>{
  const f=fixture('relations',false);await f.mount();assert.equal(f.state.title.value,'Карточки объектов РРД');assert.equal(f.state.relationsMode.value,true);assert.equal(f.state.permissionsReady.value,true);assert.equal(f.state.canUpdate.value,false);assert.equal(f.calls.length,2);assert.ok(f.calls.every(c=>c.url==='/api/access/check'));
});
test('add form preserves similarity check and server save; reset hides the form',async()=>{
  const f=fixture('layers');await f.mount();f.state.open();assert.equal(f.state.editing.value,true);f.state.form.value.name='Основание';await f.state.save();assert.equal(f.state.editing.value,false);assert.equal(f.calls.filter(c=>c.url.endsWith('/similar')).length,1);const writes=f.calls.filter(c=>c.opts.method==='POST');assert.equal(writes.length,1);assert.equal(writes[0].opts.body.kind,'layers');assert.equal(writes[0].opts.body.name,'Основание');assert.equal(writes[0].opts.headers['x-space-rrd'],'1');
});
test('all updated Vue script blocks transpile',()=>{
  for(const path of ['handbook.vue','HandbookSlidePanel.vue','PlpForm.vue','MaterialsForm.vue','ManufacturersForm.vue','reviewed-documents/Dictionaries.vue'])compile(script(read(base+path)),path+'.ts');
});
