<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { filePairs, sheetPlans, mappings, LIMITS, STATUS, type BookInfo, type SheetInfo, type Plan, type Difference, type Mapping } from '~/utils/lab-excel/core'
import '~/assets/css/lab-excel-compare.css'
import ExcelReconciliation from './ExcelReconciliation.vue'
import { STATE, changedFragments, type Workspace } from '~/utils/lab-excel/reconciliation'
type InputFile={id:string;name:string;path:string;file:File}
const mode=ref<'files'|'folders'>('files'),oldFiles=shallowRef<InputFile[]>([]),newFiles=shallowRef<InputFile[]>([])
const books=ref<BookInfo[]>([]),pairs=ref<Array<{oldId:string;newId:string}>>([]),plans=ref<Plan[]>([])
const results=shallowRef<Difference[]>([]),warnings=ref<string[]>([]),error=ref(''),notice=ref(''),busy=ref(false),progress=ref(''),hasResult=ref(false)
const workspace=shallowRef<Workspace>(),reviewStage=ref('sections'),resultPlan=ref(0),matchFilter=ref('all')
const status=ref('all'),view=ref('new'),search=ref(''),page=ref(1),activePlan=ref(0)
let worker:Worker|undefined,requestId=0,pending:{id:number;resolve:(v:any)=>void;reject:(e:Error)=>void}|undefined,timer:ReturnType<typeof setTimeout>|undefined
const oldBooks=computed(()=>books.value.filter(b=>b.id.startsWith('old-'))),newBooks=computed(()=>books.value.filter(b=>b.id.startsWith('new-')))
const plan=computed(()=>plans.value[activePlan.value])
const book=(id:string)=>books.value.find(b=>b.id===id)
const sheet=(id:string,name:string)=>book(id)?.sheets.find(s=>s.name===name)
function stop(reason='Операция отменена.'){worker?.terminate();worker=undefined;clearTimeout(timer);pending?.reject(Error(reason));pending=undefined;busy.value=false}
onBeforeUnmount(()=>stop())
function run(type:string,payload:object={}):Promise<any>{
 if(!worker){worker=new Worker(new URL('../../workers/lab-excel.worker.ts',import.meta.url),{type:'module'});worker.onmessage=({data})=>{if(data.requestId!==pending?.id)return;if(data.progress){progress.value=data.progress;return}clearTimeout(timer);const p=pending;pending=undefined;data.error?p?.reject(Error(data.error)):p?.resolve(data)};worker.onerror=()=>{const p=pending;pending=undefined;clearTimeout(timer);worker?.terminate();worker=undefined;p?.reject(Error('Не удалось запустить обработку Excel. Обновите страницу и повторите попытку.'))}}
 if(pending)return Promise.reject(Error('Дождитесь завершения текущей операции.'))
 return new Promise((resolve,reject)=>{pending={id:++requestId,resolve,reject};timer=setTimeout(()=>{stop('Обработка заняла больше двух минут. Уменьшите пакет файлов и повторите предварительное сравнение.')},120000);worker!.postMessage({requestId,type,...payload})})
}
function clearResult(){results.value=[];hasResult.value=false;page.value=1;error.value=''}
function invalidate(){workspace.value=undefined;clearResult()}
function resetLoaded(){stop();books.value=[];plans.value=[];pairs.value=[];warnings.value=[];invalidate()}
function changeMode(){resetLoaded();oldFiles.value=[];newFiles.value=[];notice.value=''}
function selectFiles(event:Event,side:'old'|'new'){
 resetLoaded();const all=Array.from((event.target as HTMLInputElement).files||[])
 const kept=all.filter(f=>/\.xlsx$/i.test(f.name)&&!f.name.startsWith('~$')).sort((a,b)=>{const x=a.webkitRelativePath||a.name,y=b.webkitRelativePath||b.name;return x<y?-1:x>y?1:0})
 notice.value=all.length!==kept.length?`Пропущено файлов: ${all.length-kept.length}. Поддерживается XLSX; временные файлы Excel не сравниваются.`:''
 const files=kept.map((file,i)=>({id:`${side}-${i}`,name:file.name,path:mode.value==='folders'?file.webkitRelativePath.split('/').slice(1).join('/')||file.name:file.name,file}))
 if(side==='old')oldFiles.value=files;else newFiles.value=files
}
async function prepare(){
 error.value='';invalidate();busy.value=true;progress.value='Чтение книг Excel…'
 try{
  if(!oldFiles.value.length||!newFiles.value.length)throw Error('Выберите старые и новые файлы.')
  const files=[...oldFiles.value,...newFiles.value]
  if(files.length>LIMITS.files||files.reduce((s,f)=>s+f.file.size,0)>LIMITS.totalBytes)throw Error('Лимит пакета: 40 файлов и 50 МиБ суммарно.')
  if(files.some(f=>f.file.size>LIMITS.fileBytes))throw Error('Один из файлов превышает 10 МиБ.')
  const data=await run('load',{files});books.value=data.books;warnings.value=data.warnings
  pairs.value=mode.value==='files'?[{oldId:oldFiles.value[0]!.id,newId:newFiles.value[0]!.id}]:filePairs(oldBooks.value,newBooks.value)
  rebuildPlans()
 }catch(e){if((e as Error).message!=='Операция отменена.')error.value=(e as Error).message;books.value=[];plans.value=[]}finally{busy.value=false}
}
function rebuildPlans(){plans.value=pairs.value.flatMap(p=>sheetPlans(book(p.oldId),book(p.newId)));activePlan.value=0;invalidate()}
function changePair(){
 const used=new Set(pairs.value.filter(p=>p.oldId).map(p=>p.newId).filter(Boolean))
 pairs.value=[...pairs.value.filter(p=>p.oldId),...newBooks.value.filter(b=>!used.has(b.id)).map(b=>({oldId:'',newId:b.id}))];rebuildPlans()
}
function replaceFields(p:Plan){
 const o=sheet(p.oldId,p.oldSheet),n=sheet(p.newId,p.newSheet)
 p.oldHeader=o?.header||1;p.newHeader=n?.header||1;p.oldKey=o?.identity||0;p.newKey=n?.identity||0
 p.fields=o&&n?mappings(o,n):(o||n)?.headers.map((label,i)=>({old:o?i:-1,next:n?i:-1,label,enabled:true,kind:'text'}))||[]
 invalidate()
}
function changeSheet(p:Plan){
 replaceFields(p)
 // Keep every unpaired new sheet visible, including after changing an existing pairing.
 const oldPlans=plans.value.filter(v=>v.oldSheet)
 const extras:Plan[]=[]
 for(const pair of pairs.value){const n=book(pair.newId);if(!n)continue;const used=new Set(oldPlans.filter(v=>v.newId===n.id).map(v=>v.newSheet));extras.push(...sheetPlans(undefined,n).filter(v=>!used.has(v.newSheet)))}
 plans.value=[...oldPlans,...extras];activePlan.value=Math.max(0,plans.value.indexOf(p));invalidate()
}
async function changeHeader(p:Plan,side:'old'|'new'){
 busy.value=true;progress.value='Чтение заголовков…';invalidate()
 try{const id=side==='old'?p.oldId:p.newId,name=side==='old'?p.oldSheet:p.newSheet;const data=await run('describe',{bookId:id,sheet:name,header:side==='old'?p.oldHeader:p.newHeader});const b=book(id)!;b.sheets[b.sheets.findIndex(s=>s.name===name)]=data.sheet;replaceFields(p)}catch(e){if((e as Error).message!=='Операция отменена.')error.value=(e as Error).message}finally{busy.value=false}
}
function mapChanged(p:Plan,f:Mapping){
 f.label=(f.old>=0?sheet(p.oldId,p.oldSheet)?.headers[f.old]:sheet(p.newId,p.newSheet)?.headers[f.next])||'Поле'
 if(f.old>=0&&f.next>=0)p.fields.forEach(other=>{if(other!==f&&other.old<0&&other.next===f.next)other.enabled=false})
 invalidate()
}
async function compare(){
 busy.value=true;invalidate();progress.value='Разбор разделов и позиций…'
 try{const data=await run('analyse',{plans:JSON.parse(JSON.stringify(plans.value))});workspace.value=data.workspace;warnings.value=data.warnings;reviewStage.value='sections'}catch(e){if((e as Error).message!=='Операция отменена.')error.value=(e as Error).message}finally{busy.value=false}
}
async function reconciliationRequest(type:string,payload:object={}){
 if(type==='suggest'||type==='reconcile')clearResult()
 busy.value=true;progress.value=type==='suggest'?'Поиск соответствующих позиций…':type==='reconcile'?'Построение отчёта…':'Проверка сохранённых решений…'
 try{return await run(type,JSON.parse(JSON.stringify(payload)))}finally{busy.value=false}
}
function acceptResult(data:any){results.value=data.rows;warnings.value=data.warnings;hasResult.value=true;page.value=1;resultPlan.value=data.rows.find((r:Difference)=>r.newRow!==null)?.planIndex||0}
async function download(){
 busy.value=true;progress.value='Подготовка отчёта…';error.value=''
 try{const data=await run('export');const url=URL.createObjectURL(new Blob([data.buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));const a=document.createElement('a');a.href=url;a.download='Сверка_Excel.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(e){if((e as Error).message!=='Операция отменена.')error.value=(e as Error).message}finally{busy.value=false}
}
function cancel(){resetLoaded();notice.value='Обработка отменена. Для повторного запуска нажмите «Предварительное сравнение».'}
const counts=computed(()=>Object.fromEntries(Object.keys(STATUS).map(s=>[s,results.value.filter(r=>r.status===s).length])))
const flat=computed(()=>results.value.flatMap((r,i)=>(view.value!=='fields'?[null]:r.changes.length?r.changes:[null]).map((c,j)=>({r,c,id:`${i}-${j}`}))))
const filtered=computed(()=>{const q=search.value.trim().toLowerCase();return flat.value.filter(({r,c})=>(view.value!=='new'||r.newRow!==null&&r.planIndex===resultPlan.value)&&(matchFilter.value==='all'||r.matchState===matchFilter.value)&&(status.value==='all'||status.value==='changes'&&r.status!=='same'||r.status===status.value)&&(!q||[r.oldFile,r.newFile,r.oldSheet,r.newSheet,r.section,r.oldItem,r.newItem,r.oldName,r.newName,r.oldQuantity,r.newQuantity,r.oldUnit,r.newUnit,c?.field,c?.before,c?.after].join(' ').toLowerCase().includes(q)))})
const pages=computed(()=>Math.max(1,Math.ceil(filtered.value.length/50))),visible=computed(()=>filtered.value.slice((page.value-1)*50,page.value*50))
watch([status,search,view,resultPlan,matchFilter],()=>page.value=1)
const resultSheets=computed(()=>[...new Map(results.value.filter(r=>r.newRow!==null).map(r=>[r.planIndex!,`${r.newFile} / ${r.newSheet}`])).entries()])
const resultHeaders=computed(()=>results.value.find(r=>r.planIndex===resultPlan.value&&r.newRow!==null)?.newHeaders||[])
const pendingCount=computed(()=>results.value.filter(r=>r.matchState==='pending').length)
function cellTitle(r:Difference,col:number){const c=r.changes.find(c=>c.column===col);return [c?`Было: ${display(c.before)}`:'',...(r.oldRefs||[]),r.groupNote||''].filter(Boolean).join('\n')}
function cellParts(r:Difference,col:number){const c=r.changes.find(c=>c.column===col);return c&&r.oldRefs?.length?changedFragments(String(c.before??''),String(r.newValues?.[col]??'')):[{text:display(r.newValues?.[col]),changed:false}]}
function display(v:unknown){return v===null||v===undefined||v===''?'—':String(v)}
</script>
<template>
 <section class="lab-excel">
  <header class="lex-head"><div><h2>Сверка таблиц Excel</h2><p>Сравнение содержания старых и новых ведомостей, независимо от порядка строк.</p></div><span class="lex-local">Файлы обрабатываются в браузере</span></header>
  <div class="lex-controls">
   <fieldset :disabled="busy" class="lex-upload"><legend>1. Выберите таблицы для сравнения</legend>
    <label class="lex-mode">Режим <select v-model="mode" @change="changeMode"><option value="files">Два файла</option><option value="folders">Две папки</option></select></label>
    <div class="lex-two"><label>Старая версия <input v-if="mode==='files'" aria-label="Старый Excel-файл" type="file" accept=".xlsx" @change="selectFiles($event,'old')"/><input v-else aria-label="Папка старых таблиц" type="file" webkitdirectory multiple @change="selectFiles($event,'old')"/><small>{{oldFiles.length}} файл(ов)<span v-if="mode==='files'&&oldFiles[0]"> · {{oldFiles[0].name}}</span></small></label>
    <label>Новая версия <input v-if="mode==='files'" aria-label="Новый Excel-файл" type="file" accept=".xlsx" @change="selectFiles($event,'new')"/><input v-else aria-label="Папка новых таблиц" type="file" webkitdirectory multiple @change="selectFiles($event,'new')"/><small>{{newFiles.length}} файл(ов)<span v-if="mode==='files'&&newFiles[0]"> · {{newFiles[0].name}}</span></small></label></div>
    <div class="lex-actions"><button type="button" class="lex-primary" :disabled="!oldFiles.length||!newFiles.length" @click="prepare">Предварительное сравнение</button><small>XLSX · до 10 МиБ на файл · 40 файлов / 50 МиБ на пакет</small></div>
   </fieldset>
   <p v-if="notice" class="lex-notice" role="status">{{notice}}</p><p v-if="error" class="lex-error" role="alert">{{error}}</p>
   <div v-if="busy" class="lex-progress" role="status">{{progress}} <button type="button" @click="cancel">Отменить</button></div>
   <details v-if="books.length" class="lex-pairs"><summary>Пары файлов и листов · {{pairs.length}} файловых пар / {{plans.length}} листов</summary>
    <p>Папки сопоставляются по относительному пути и имени. Новые и удалённые файлы также попадут в отчёт. Изменение пары сбрасывает настройки её полей.</p>
    <div v-for="(p,i) in pairs" :key="i" class="lex-pair"><span>{{book(p.oldId)?.path||'Нет старого файла'}}</span><span>→</span><select v-if="p.oldId" v-model="p.newId" :disabled="busy" aria-label="Соответствующий новый файл" @change="changePair"><option value="">Нет нового файла</option><option v-for="b in newBooks" :key="b.id" :value="b.id" :disabled="pairs.some(other=>other!==p&&other.oldId&&other.newId===b.id)">{{b.path}}</option></select><span v-else>{{book(p.newId)?.path}}</span></div>
   </details>
   <details v-if="plans.length" :open="!workspace" class="lex-settings-details"><summary>Поля сравнения и параметры сопоставления</summary><fieldset :disabled="busy" class="lex-settings"><legend>Настройка полей сравнения</legend>
    <label>Лист / пара <select v-model.number="activePlan" aria-label="Настраиваемая пара"><option v-for="(p,i) in plans" :key="i" :value="i">{{book(p.oldId)?.path||'Новый файл'}} / {{p.oldSheet||'—'}} → {{p.newSheet||'Удалённый лист'}}</option></select></label>
    <template v-if="plan">
     <div class="lex-two"><label>Старый лист <strong>{{plan.oldSheet||'Нет'}}</strong></label><label>Новый лист <select v-if="plan.oldSheet&&plan.newId" v-model="plan.newSheet" aria-label="Соответствующий новый лист" @change="changeSheet(plan)"><option value="">Нет нового листа</option><option v-for="s in book(plan.newId)?.sheets||[]" :key="s.name" :value="s.name" :disabled="plans.some(other=>other!==plan&&other.oldSheet&&other.newId===plan.newId&&other.newSheet===s.name)">{{s.name}}</option></select><strong v-else>{{plan.newSheet||'Нет'}}</strong></label></div>
     <div class="lex-two"><label>Строка заголовков в старом <input v-model.number="plan.oldHeader" type="number" min="1" :disabled="!plan.oldSheet" aria-label="Строка старых заголовков" @change="changeHeader(plan,'old')"/></label><label>Строка заголовков в новом <input v-model.number="plan.newHeader" type="number" min="1" :disabled="!plan.newSheet" aria-label="Строка новых заголовков" @change="changeHeader(plan,'new')"/></label></div>
     <div class="lex-two"><label>Сопоставлять старые строки по <select v-model.number="plan.oldKey" :disabled="!plan.oldSheet" aria-label="Ключ старых строк" @change="invalidate"><option v-for="(h,i) in sheet(plan.oldId,plan.oldSheet)?.headers||[]" :key="i" :value="i">{{i+1}}. {{h}}</option></select></label><label>Сопоставлять новые строки по <select v-model.number="plan.newKey" :disabled="!plan.newSheet" aria-label="Ключ новых строк" @change="invalidate"><option v-for="(h,i) in sheet(plan.newId,plan.newSheet)?.headers||[]" :key="i" :value="i">{{i+1}}. {{h}}</option></select></label></div>
     <details><summary>Первые строки после заголовка</summary><div class="lex-two"><pre>{{sheet(plan.oldId,plan.oldSheet)?.preview.map(r=>r.map(display).join(' | ')).join('\n')}}</pre><pre>{{sheet(plan.newId,plan.newSheet)?.preview.map(r=>r.map(display).join(' | ')).join('\n')}}</pre></div></details>
     <div class="lex-map-scroll"><table class="lex-map"><thead><tr><th>Сверять</th><th>Старое поле</th><th>Новое поле</th><th>Как сравнивать</th></tr></thead><tbody><tr v-for="(f,i) in plan.fields" :key="i"><td><input v-model="f.enabled" type="checkbox" :aria-label="'Сравнивать '+f.label" @change="invalidate"/></td><td><select v-model.number="f.old" aria-label="Старое поле" @change="mapChanged(plan,f)"><option :value="-1">Нет столбца</option><option v-for="(h,j) in sheet(plan.oldId,plan.oldSheet)?.headers||[]" :key="j" :value="j">{{j+1}}. {{h}}</option></select></td><td><select v-model.number="f.next" aria-label="Новое поле" @change="mapChanged(plan,f)"><option :value="-1">Нет столбца</option><option v-for="(h,j) in sheet(plan.newId,plan.newSheet)?.headers||[]" :key="j" :value="j">{{j+1}}. {{h}}</option></select></td><td><select v-model="f.kind" aria-label="Тип сравнения" @change="invalidate"><option value="text">Текст / дата / реквизит</option><option value="number">Число</option></select></td></tr></tbody></table></div>
     <button type="button" @click="plan.fields.push({old:-1,next:-1,label:'Новое поле',enabled:false,kind:'text'});invalidate()">Добавить соответствие полей</button>
    </template>
    <div class="lex-actions"><button class="lex-primary" type="button" @click="compare">Сопоставить разделы</button><small>Далее: проверка разделов → проверка позиций → отчёт. Отсутствующие в одной книге столбцы по умолчанию не сравниваются.</small></div>
   </fieldset></details>
   <details v-if="warnings.length" class="lex-notice"><summary>Замечания к обработке: {{warnings.length}}</summary><ul><li v-for="(w,i) in warnings" :key="i">{{w}}</li></ul></details>
  </div>
  <ExcelReconciliation v-if="workspace" :key="workspace.signature" :workspace="workspace" :busy="busy" :request="reconciliationRequest" @result="acceptResult" @invalidate="clearResult" @stage="reviewStage=$event"/>
  <section v-if="hasResult&&reviewStage==='report'" class="lex-results">
   <div class="lex-summary"><span v-for="(label,key) in STATUS" :key="key" :class="'lex-status-'+key">{{label}}: {{counts[key]||0}}</span></div>
   <div class="lex-actions"><h3>Результат сверки</h3><select v-model="view" aria-label="Вид отчёта"><option value="new">Новая ведомость</option><option value="positions">Было / стало и удаления</option><option value="fields">Изменённые поля</option></select><select v-model="status" aria-label="Показать результаты"><option value="changes">Только отличия и спорные строки</option><option value="all">Все строки</option><option v-for="(label,key) in STATUS" :key="key" :value="key">{{label}}</option></select><input v-model="search" aria-label="Поиск по результатам" placeholder="Файл, наименование, поле, значение…"/><button :disabled="busy" type="button" @click="download">Скачать отчёт XLSX</button></div>
   <div class="lex-actions"><label>Сопоставление <select v-model="matchFilter" aria-label="Состояние сопоставления"><option value="all">Все соответствия</option><option v-for="(label,key) in STATE" :key="key" :value="key">{{label}}</option></select></label><label v-if="view==='new'">Новый файл / лист <select v-model.number="resultPlan" aria-label="Лист новой ведомости"><option v-for="[id,label] in resultSheets" :key="id" :value="id">{{label}}</option></select></label></div>
   <p v-if="pendingCount" class="lex-notice">Предварительный отчёт: проверьте соответствие {{pendingCount}} строк. Статус изменения и подтверждение пары показаны отдельно.</p>
   <p class="lex-legend">Жёлтый — изменено; синий — добавлено; серый — удалено; фиолетовый — проверьте соответствие. Новое число: зелёный — увеличение, красный — уменьшение. Пункты и порядок строк взяты из новой ведомости; старые позиции без соответствия показаны в конце. Номера строк Excel указаны отдельно. Для фиолетовых строк сначала проверьте соответствие.</p>
   <div v-if="view==='new'" class="lex-table-wrap"><table class="lex-table lex-new-table"><thead><tr><th>Сопоставление / изменения</th><th v-for="(h,i) in resultHeaders" :key="i">{{h}}</th></tr></thead><tbody><template v-for="({r,id},index) in visible" :key="id"><tr v-if="index===0||visible[index-1]?.r.section!==r.section" class="lex-section-row"><th :colspan="resultHeaders.length+1">{{r.section}}</th></tr><tr :class="'lex-status-'+r.status"><td><strong>{{r.matchState?STATE[r.matchState]:''}}</strong><small>{{STATUS[r.status]}}</small><details><summary>Исходные позиции и отличия</summary><small v-for="ref in r.oldRefs" :key="ref">{{ref}}</small><p v-for="(c,j) in r.changes" :key="j">{{c.field}}: {{display(c.before)}} → {{display(c.after)}}</p><small>{{r.groupNote}}</small><small v-if="r.oldDescription">Исходное описание: {{r.oldDescription}}</small></details></td><td v-for="(_,i) in resultHeaders" :key="i" :title="cellTitle(r,i)" :class="r.changedColumns?.includes(i)?(r.quantityChanged&&plans[r.planIndex||0]?.fields.some(f=>f.next===i&&f.kind==='number')?(r.quantityDelta!==null&&r.quantityDelta>0?'lex-increase':r.quantityDelta!==null&&r.quantityDelta<0?'lex-decrease':'lex-changed'):'lex-changed'):''"><template v-for="(part,k) in cellParts(r,i)" :key="k"><mark v-if="part.changed" class="lex-word-change">{{part.text}}</mark><template v-else>{{part.text}}</template></template></td></tr></template><tr v-if="!visible.length"><td :colspan="resultHeaders.length+1">Нет строк по выбранным условиям. Удаления доступны в виде «Было / стало и удаления».</td></tr></tbody></table></div>
   <div v-else-if="view==='positions'" class="lex-table-wrap"><table class="lex-table lex-positions"><thead><tr><th>Пункт новой ведомости</th><th>Статус / источник</th><th>Наименование: было</th><th>Наименование: стало</th><th>Ед. изм.</th><th>Объём: было</th><th>Объём: стало</th><th>Δ объёма</th></tr></thead><tbody>
    <tr v-for="{r,id} in visible" :key="id" :class="'lex-status-'+r.status"><td><strong>{{display(r.newItem)}}</strong><small>Ранее: {{display(r.oldItem)}}</small></td><td>{{STATUS[r.status]}}<small v-if="r.matchState">{{STATE[r.matchState]}}</small><small v-if="r.groupNote">{{r.groupNote}}</small><small>{{r.newRow!==null?r.newFile:r.oldFile}} / {{r.newRow!==null?r.newSheet:r.oldSheet}}</small><small>{{r.section}}</small><details><summary>Сопоставление</summary><small>{{r.method}}</small><small>{{r.oldFile||'—'}} / {{r.oldSheet||'—'}} → {{r.newFile||'—'}} / {{r.newSheet||'—'}}</small><small>Строки Excel: {{r.oldRow??'—'}} → {{r.newRow??'—'}}</small></details></td><td>{{display(r.oldName)}}</td><td :class="{'lex-changed':r.nameChanged}">{{display(r.newName)}}</td><td :class="{'lex-changed':r.unitChanged}">{{display(r.newUnit)}}<small v-if="r.unitChanged||r.newRow===null">Ранее: {{display(r.oldUnit)}}</small></td><td>{{display(r.oldQuantity)}}</td><td :class="r.quantityChanged?(r.quantityDelta===null?'lex-changed':r.quantityDelta>0?'lex-increase':r.quantityDelta<0?'lex-decrease':'lex-changed'):''">{{display(r.newQuantity)}}</td><td>{{r.quantityDelta===null?'—':(r.quantityDelta>0?'+':'')+Number(r.quantityDelta.toPrecision(12))}}</td></tr>
    <tr v-if="!visible.length"><td colspan="8">{{results.length?'Нет строк по выбранным условиям.':'Нет строк данных для сравнения. Проверьте выбранные листы и заголовки.'}}</td></tr>
   </tbody></table></div>
   <div v-else class="lex-table-wrap"><table class="lex-table"><thead><tr><th>Файл / лист / строки</th><th>Статус</th><th>Наименование: было → стало</th><th>Поле</th><th>Было</th><th>Стало</th><th>Δ</th></tr></thead><tbody><tr v-for="{r,c,id} in visible" :key="id" :class="'lex-status-'+r.status"><td>{{r.oldFile||'—'}} → {{r.newFile||'—'}}<small>{{r.oldSheet||'—'}} → {{r.newSheet||'—'}} · строки {{r.oldRow??'—'}} → {{r.newRow??'—'}}</small><small>{{r.section}}</small><small>Пункт новой ведомости: {{display(r.newItem)}} · ранее: {{display(r.oldItem)}}</small></td><td>{{STATUS[r.status]}}<small v-if="r.matchState">{{STATE[r.matchState]}}</small><small v-if="r.groupNote">{{r.groupNote}}</small><small>{{r.method}}<template v-if="r.score!==null&&r.status==='review'"> · {{Math.round(r.score*100)}}%</template></small></td><td>{{r.oldName||'—'}}<br/>→ {{r.newName||'—'}}</td><td>{{c?.field||'—'}}</td><td>{{display(c?.before)}}</td><td :class="r.status==='review'?'':c?.delta!=null?(c.delta>0?'lex-increase':c.delta<0?'lex-decrease':'lex-changed'):r.status==='changed'?'lex-changed':''">{{display(c?.after)}}</td><td>{{c?.delta==null?'—':(c.delta>0?'+':'')+Number(c.delta.toPrecision(12))}}</td></tr><tr v-if="!visible.length"><td colspan="7">{{results.length?'Нет строк по выбранным условиям.':'Нет строк данных для сравнения. Проверьте выбранные листы и заголовки.'}}</td></tr></tbody></table></div>
   <footer class="lex-actions"><span>Показано {{filtered.length?((page-1)*50+1):0}}–{{Math.min(page*50,filtered.length)}} из {{filtered.length}}</span><button :disabled="page===1" @click="page--">Назад</button><span>{{page}} / {{pages}}</span><button :disabled="page>=pages" @click="page++">Вперёд</button></footer>
  </section>
  <div v-if="!workspace&&!busy" class="lex-empty">Выберите файлы, проверьте пары и поля, затем нажмите «Сопоставить разделы».</div>
 </section>
</template>
