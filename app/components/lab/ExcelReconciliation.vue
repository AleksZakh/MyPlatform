<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { STATE, validateChoices, validateGroups, readDecisions, type Workspace, type SectionChoice, type RowGroup, type Position, type Candidate, type SavedDecisions } from '~/utils/lab-excel/reconciliation'
const props=defineProps<{workspace:Workspace;busy:boolean;request:(type:string,payload?:object)=>Promise<any>}>()
const emit=defineEmits<{result:[data:any];invalidate:[];stage:[value:string]}>()
const ws=props.workspace
const stage=ref('sections'),choices=ref<SectionChoice[]>(structuredClone(ws.choices)),groups=shallowRef<RowGroup[]>([]),candidates=shallowRef<Record<string,Candidate[]>>({})
const error=ref(''),message=ref(''),warnings=ref<string[]>([]),remember=ref(true),saved=ref<SavedDecisions|null>(null)
const sectionSearch=ref(''),oldSectionSearch=ref(''),activeSection=ref(ws.choices[0]?.next||''),sectionPage=ref(1)
const rowSearch=ref(''),oldSearch=ref(''),onlyPending=ref(true),rowPage=ref(1),activeRow=ref(''),showOld=ref(false),allSections=ref(false)
const draftOld=ref<string[]>([]),draftNew=ref<string[]>([]),aggregate=ref(false),groupMode=ref(false),extraSearch=ref('')
const positions=new Map(ws.positions.map(p=>[p.id,p])),sections=new Map(ws.sections.map(s=>[s.id,s]))
const newSections=ws.sections.filter(s=>s.side==='new'),oldSections=ws.sections.filter(s=>s.side==='old')
const storageKey='space.lab.excel.reconciliation.v3.'+ws.signature
const activeChoice=computed(()=>choices.value.find(c=>c.next===activeSection.value))
const sectionList=computed(()=>newSections.filter(s=>[s.title,s.file,s.sheet].join(' ').toLowerCase().includes(sectionSearch.value.toLowerCase())))
const sectionVisible=computed(()=>sectionList.value.slice((sectionPage.value-1)*15,sectionPage.value*15))
const oldSectionList=computed(()=>oldSections.filter(s=>s.plan===sections.get(activeSection.value)?.plan&&[s.title,s.file,s.sheet].join(' ').toLowerCase().includes(oldSectionSearch.value.toLowerCase())))
const assigned=computed(()=>new Map(groups.value.flatMap(g=>[...g.old,...g.next].map(id=>[id,g] as const))))
const newRows=ws.positions.filter(p=>p.side==='new'),oldRows=ws.positions.filter(p=>p.side==='old')
const pendingCount=computed(()=>newRows.filter(p=>!assigned.value.has(p.id)||assigned.value.get(p.id)?.state==='pending').length)
const unusedOld=computed(()=>oldRows.filter(p=>!assigned.value.has(p.id)))
const rowList=computed(()=> (showOld.value?oldRows:newRows).filter(p=>{
 const g=assigned.value.get(p.id);return (!onlyPending.value||!g||g.state==='pending')&&[p.item,p.name,p.description,p.sectionTitle,p.parent,p.file].join(' ').toLowerCase().includes(rowSearch.value.toLowerCase())
}))
const rowVisible=computed(()=>rowList.value.slice((rowPage.value-1)*15,rowPage.value*15))
const active=computed(()=>positions.get(activeRow.value)),currentGroup=computed(()=>assigned.value.get(activeRow.value))
const activeCandidates=computed(()=>candidates.value[activeRow.value]||[])
const oldPool=computed(()=>{
 const n=active.value;if(!n)return []
 const allowed=new Set(choices.value.find(c=>c.next===n.section)?.old||[])
 const q=oldSearch.value.toLowerCase().trim()
 return oldRows.filter(p=>p.plan===n.plan&&(allSections.value||allowed.has(p.section)||draftOld.value.includes(p.id))&&(!q||[p.item,p.name,p.description,p.parent,p.sectionTitle].join(' ').toLowerCase().includes(q)))
})
const moreNew=computed(()=>newRows.filter(p=>p.plan===active.value?.plan&&[p.item,p.name,p.sectionTitle].join(' ').toLowerCase().includes(extraSearch.value.toLowerCase())).slice(0,80))
function changeStage(value:string){stage.value=value;emit('stage',value);error.value=''}
function stored():SavedDecisions{return {version:1,signature:ws.signature,choices:structuredClone(choices.value.map(c=>({...c,old:[...c.old]}))),groups:groups.value.filter(g=>g.state==='confirmed').map(g=>({...g,old:[...g.old],next:[...g.next]}))}}
function persist(){if(!remember.value)return;try{localStorage.setItem(storageKey,JSON.stringify(stored()))}catch{message.value='Не удалось сохранить решения в браузере. Используйте «Скачать решения».'}}
function changed(){emit('invalidate');persist()}
function editChoice(id:string,checked:boolean){const c=activeChoice.value;if(!c)return;c.old=checked?[...new Set([...c.old,id])]:c.old.filter(x=>x!==id);c.confirmed=false;changed()}
function newSection(){if(activeChoice.value){activeChoice.value.old=[];activeChoice.value.confirmed=false;changed()}}
function confirmSection(){if(activeChoice.value){activeChoice.value.confirmed=true;changed()}}
async function suggest(){
 error.value='';try{
  const approved=validateChoices(ws,choices.value.map(c=>({...c,confirmed:true})),true)
  const fixed=groups.value.filter(g=>g.state==='confirmed')
  const data=await props.request('suggest',{choices:approved,fixed})
  choices.value=approved;groups.value=data.groups;candidates.value=data.candidates;warnings.value=data.warnings
  persist();emit('invalidate');changeStage('rows');rowPage.value=1
  const first=newRows.find(p=>!assigned.value.has(p.id)||assigned.value.get(p.id)?.state==='pending')||newRows[0]||oldRows[0];if(first)selectRow(first.id)
 }catch(e){error.value=(e as Error).message}
}
function selectRow(id:string){
 activeRow.value=id;const p=positions.get(id)!,g=assigned.value.get(id)
 draftOld.value=g?[...g.old]:p.side==='old'?[id]:[];draftNew.value=g?[...g.next]:p.side==='new'?[id]:[]
 aggregate.value=g?.aggregate||false;groupMode.value=(g?.old.length||0)>1||(g?.next.length||0)>1;oldSearch.value='';extraSearch.value='';allSections.value=false;error.value=''
}
function toggle(list:'old'|'new',id:string,on:boolean){const target=list==='old'?draftOld:draftNew;target.value=on?[...new Set([...target.value,id])]:target.value.filter(v=>v!==id)}
function chooseCandidate(id:string){draftOld.value=[id];draftNew.value=[activeRow.value];aggregate.value=false;groupMode.value=false}
function commit(old:string[],next:string[],sum=false){
 error.value='';try{
  const current=currentGroup.value,refs=new Set([...old,...next]);if(!refs.size)throw Error('Выберите позиции.')
  // Only the group being edited may replace a prior manual decision. Other
  // confirmed pairs must be explicitly released before reusing their rows.
  const retained=groups.value.filter(g=>g.id!==current?.id&&!(g.state!=='confirmed'&&[...g.old,...g.next].some(id=>refs.has(id))))
  const g:RowGroup={id:'manual:'+([...next,...old][0]!),old:[...old],next:[...next],state:'confirmed',aggregate:sum,reason:old.length&&next.length?'Пара / группа подтверждена пользователем':old.length?'Удаление подтверждено пользователем':'Новая позиция подтверждена пользователем'}
  const validated=validateGroups(ws,[...retained,g]);groups.value=validated;changed();selectRow(activeRow.value);message.value='Решение сохранено.'
 }catch(e){error.value=(e as Error).message}
}
function confirm(){commit(draftOld.value,draftNew.value,aggregate.value)}
function markNew(){commit([], [activeRow.value])}
function markRemoved(){commit([activeRow.value],[])}
function release(){const g=currentGroup.value;if(g){groups.value=groups.value.filter(v=>v.id!==g.id);changed();selectRow(activeRow.value)}}
function confirmAutomatic(){groups.value=groups.value.map(g=>g.state==='automatic'?{...g,state:'confirmed',reason:g.reason+'; подтверждено пользователем'}:g);changed()}
async function makeReport(){error.value='';try{const data=await props.request('reconcile',{choices:choices.value,groups:groups.value});emit('result',data);changeStage('report');persist()}catch(e){error.value=(e as Error).message}}
async function restore(decisions:unknown){error.value='';try{const parsed=readDecisions(ws,decisions);const data=await props.request('restore',{decisions:parsed});choices.value=data.decisions.choices;groups.value=data.decisions.groups;candidates.value={};saved.value=null;changed();changeStage('sections');message.value='Решения восстановлены. Нажмите «Подтвердить разделы и найти строки»: ручные пары сохранятся.'}catch(e){error.value=(e as Error).message}}
function forget(){try{localStorage.removeItem(storageKey);saved.value=null;remember.value=false;message.value='Сохранённые на устройстве решения для этих файлов удалены. Текущие пары остаются открытыми.'}catch{error.value='Не удалось удалить сохранённые решения.'}}
watch(()=>rowList.value.length,()=>rowPage.value=Math.min(rowPage.value,Math.max(1,Math.ceil(rowList.value.length/15))))
function downloadDecisions(){const url=URL.createObjectURL(new Blob([JSON.stringify(stored(),null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='Сверка_решения.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
async function importDecisions(event:Event){const input=event.target as HTMLInputElement,f=input.files?.[0];if(!f)return;try{if(f.size>5*1024*1024)throw Error('Файл решений больше 5 МиБ.');await restore(JSON.parse(await f.text()))}catch(e){error.value=(e as Error).message}finally{input.value=''}}
function stateOf(p:Position){const g=assigned.value.get(p.id);return g?STATE[g.state]:p.side==='new'?'Нет подтверждённой пары':'Нет новой позиции'}
function brief(ids:string[]){return ids.map(id=>{const p=positions.get(id)!;return `${p.item||'—'} · ${p.name}`}).join('\n')}
function value(v:unknown){return v===null||v===undefined||v===''?'—':String(v)}
onMounted(()=>{try{const raw=localStorage.getItem(storageKey);if(raw)saved.value=readDecisions(ws,JSON.parse(raw))}catch{message.value='Сохранённые решения не подошли к текущим настройкам.'}})
</script>
<template>
 <section class="lex-reconciliation">
  <nav class="lex-actions lex-steps" aria-label="Этапы сверки"><button :disabled="busy" :aria-current="stage==='sections'?'step':undefined" @click="changeStage('sections')">2. Разделы</button><button :disabled="busy||choices.some(c=>!c.confirmed)" :aria-current="stage==='rows'?'step':undefined" @click="changeStage('rows')">3. Позиции</button><button :disabled="busy||choices.some(c=>!c.confirmed)" :aria-current="stage==='report'?'step':undefined" @click="makeReport">4. Отчёт</button></nav>
  <p v-if="error" class="lex-error" role="alert">{{error}}</p><p v-if="message" class="lex-notice" role="status">{{message}}</p>
  <div v-if="saved" class="lex-notice">Для этих файлов и настроек найдены сохранённые решения. <button :disabled="busy" @click="restore(saved)">Восстановить решения</button></div>
  <details class="lex-pairs"><summary>Сохранение решений</summary><div class="lex-actions"><label><input v-model="remember" type="checkbox" @change="persist"/>Сохранять решения на этом устройстве</label><button :disabled="busy" @click="downloadDecisions">Скачать решения</button><button :disabled="busy" @click="forget">Удалить сохранённые решения</button><label>Загрузить решения <input :disabled="busy" type="file" accept=".json,application/json" aria-label="Файл решений" @change="importDecisions"/></label></div><p>Сохраняются соответствия разделов и подтверждённые пары. Они подходят только к этим версиям файлов и настройкам полей. Сами ведомости в браузере не сохраняются.</p></details>
  <fieldset v-if="stage==='sections'" :disabled="busy"><legend>Сопоставление разделов</legend>
   <p>Проверьте предложенные разделы. Для объединения выберите несколько исходных; для разделения один исходный раздел можно указать у нескольких новых. Пустой выбор означает новый раздел.</p>
   <div v-if="!newSections.length" class="lex-notice">В новых файлах нет позиций. На следующем шаге можно подтвердить удаления из исходной ведомости.</div>
   <div v-else class="lex-review-grid"><div><label>Найти новый раздел <input v-model="sectionSearch" @input="sectionPage=1"/></label><div class="lex-review-list"><button v-for="s in sectionVisible" :key="s.id" :class="{'lex-selected':activeSection===s.id}" @click="activeSection=s.id;oldSectionSearch=''">{{s.title}}<small>{{s.file}} / {{s.sheet}} · {{s.positionIds.length}} позиций · {{choices.find(c=>c.next===s.id)?.confirmed?'Подтверждён':'Проверьте'}}</small></button></div><div class="lex-actions"><button :disabled="sectionPage===1" @click="sectionPage--">Назад</button><span>{{sectionPage}} / {{Math.max(1,Math.ceil(sectionList.length/15))}}</span><button :disabled="sectionPage*15>=sectionList.length" @click="sectionPage++">Далее</button></div></div>
    <div v-if="activeChoice"><h3>{{sections.get(activeSection)?.title}}</h3><p>Связан с: {{activeChoice.old.map(id=>sections.get(id)?.title).join(' + ')||'Нет исходного раздела'}}</p><label>Найти исходный раздел <input v-model="oldSectionSearch"/></label><div class="lex-review-list"><label v-for="s in oldSectionList" :key="s.id" class="lex-check-row"><input type="checkbox" :checked="activeChoice.old.includes(s.id)" @change="editChoice(s.id,($event.target as HTMLInputElement).checked)"/><span>{{s.title}}<small>{{s.file}} / {{s.sheet}} · {{s.positionIds.length}} позиций</small></span></label></div><div class="lex-actions"><button @click="newSection">Это новый раздел</button><button @click="confirmSection">Подтвердить этот раздел</button></div></div>
   </div>
   <div class="lex-actions"><span>Подтверждено разделов: {{choices.filter(c=>c.confirmed).length}} / {{choices.length}}</span><button class="lex-primary" @click="suggest">Подтвердить разделы и найти строки</button></div>
  </fieldset>
  <fieldset v-if="stage==='rows'" :disabled="busy"><legend>Сопоставление позиций</legend>
   <p>Ожидают проверки: {{pendingCount}} новых позиций. Исходных позиций без пары: {{unusedOld.length}}. Идентификатор учитывается как описание, а не уникальный код.</p>
   <p v-for="w in warnings" :key="w" class="lex-notice">{{w}}</p>
   <div class="lex-actions"><label><input v-model="showOld" type="checkbox" @change="rowPage=1;activeRow='';draftOld=[];draftNew=[]"/>Исходные позиции / удаления</label><label><input v-model="onlyPending" type="checkbox" @change="rowPage=1"/>Только требующие проверки</label><button @click="confirmAutomatic">Подтвердить точные автоматические пары</button><button @click="suggest">Пересчитать предложения</button></div>
   <div class="lex-review-grid"><div><label>Поиск позиций <input v-model="rowSearch" @input="rowPage=1"/></label><div class="lex-review-list"><button v-for="p in rowVisible" :key="p.id" :class="{'lex-selected':activeRow===p.id}" @click="selectRow(p.id)"><strong>{{p.item||'—'}} · {{p.name||'Без наименования'}}</strong><small>{{p.sectionTitle}} · {{value(p.quantity)}} {{value(p.unit)}} · {{stateOf(p)}}</small></button><p v-if="!rowList.length">Нет позиций по выбранным условиям. Для просмотра подтверждённых снимите фильтр.</p></div><div class="lex-actions"><button :disabled="rowPage===1" @click="rowPage--">Назад</button><span>{{rowPage}} / {{Math.max(1,Math.ceil(rowList.length/15))}}</span><button :disabled="rowPage*15>=rowList.length" @click="rowPage++">Далее</button></div></div>
    <div v-if="active" class="lex-row-editor"><h3>{{active.side==='new'?'Новая':'Исходная'}} позиция {{active.item||'—'}}</h3><p>{{active.name}}</p><p>{{active.file}} / {{active.sheet}} / {{active.sectionTitle}} · строка Excel {{active.row}}</p><p>Объём: <strong>{{value(active.quantity)}} {{value(active.unit)}}</strong></p><p v-if="active.parent">Родительская работа: {{active.parent}}</p><p v-if="active.description">Идентификатор — описание: {{active.description}}</p><p v-if="active.drawing">Чертёж: {{active.drawing}}</p>
     <div v-if="currentGroup" class="lex-notice"><strong>{{STATE[currentGroup.state]}}</strong><p>{{currentGroup.reason}}</p><p>Исходные: {{brief(currentGroup.old)||'нет'}}</p><p>Новые: {{brief(currentGroup.next)||'нет'}}</p><button @click="release">Снять соответствие</button></div>
     <template v-if="active.side==='new'">
      <details :open="!currentGroup"><summary>Предложенные исходные позиции ({{activeCandidates.length}})</summary><div class="lex-review-list"><button v-for="c in activeCandidates" :key="c.old" @click="chooseCandidate(c.old)">{{positions.get(c.old)?.item||'—'}} · {{positions.get(c.old)?.name}}<small>{{positions.get(c.old)?.parent}}</small><small>{{value(positions.get(c.old)?.quantity)}} {{value(positions.get(c.old)?.unit)}} · {{c.reasons.join('; ')}}</small></button></div></details>
      <label class="lex-check-row"><input v-model="allSections" type="checkbox"/>Искать по всем разделам этой пары листов</label><label>Поиск исходной позиции <input v-model="oldSearch" placeholder="Наименование, пункт, описание, раздел…"/></label>
      <div class="lex-review-list lex-candidate-pool"><label v-for="p in oldPool.slice(0,80)" :key="p.id" class="lex-check-row"><input type="checkbox" :checked="draftOld.includes(p.id)" @change="toggle('old',p.id,($event.target as HTMLInputElement).checked)"/><span>{{p.item||'—'}} · {{p.name}}<small>{{p.sectionTitle}} · {{value(p.quantity)}} {{value(p.unit)}}<template v-if="p.parent"> · {{p.parent}}</template></small><small v-if="p.description">Описание: {{p.description}}</small><small v-if="assigned.get(p.id)?.state==='confirmed'&&assigned.get(p.id)?.id!==currentGroup?.id">Уже подтверждена в другой группе. Сначала снимите её соответствие.</small></span></label></div><small v-if="oldPool.length>80">Показаны первые 80 из {{oldPool.length}}. Уточните поиск.</small>
      <p>Выбрано исходных: {{draftOld.length}}, новых: {{draftNew.length}}. {{brief(draftOld)}}</p><p v-if="draftOld.length>1||draftNew.length>1">Группа {{draftOld.length}} → {{draftNew.length}} · {{aggregate?'Суммирование включено':'Без суммирования объёмов'}}</p>
      <label class="lex-check-row"><input v-model="groupMode" type="checkbox"/>Объединение или разделение позиций</label>
      <div v-if="groupMode" class="lex-pairs"><p>Выберите все новые позиции, относящиеся к одной группе. Каждая исходная и новая строка может входить только в одну подтверждённую группу.</p><label>Найти новые позиции группы <input v-model="extraSearch"/></label><div class="lex-review-list"><label v-for="p in moreNew" :key="p.id" class="lex-check-row"><input type="checkbox" :checked="draftNew.includes(p.id)" @change="toggle('new',p.id,($event.target as HTMLInputElement).checked)"/><span>{{p.item||'—'}} · {{p.name}}<small>{{value(p.quantity)}} {{value(p.unit)}} · {{p.sectionTitle}}</small></span></label></div><p>Выбрано новых: {{draftNew.length}}</p><label class="lex-check-row"><input v-model="aggregate" type="checkbox"/>Подтверждаю: объёмы этой группы можно суммировать</label><small>Суммирование допускается только для числовых объёмов в одинаковых единицах. Проверьте, что это самостоятельные слагаемые, а не итог и его составляющие.</small></div>
      <div class="lex-actions"><button class="lex-primary" :disabled="!draftOld.length||!draftNew.length" @click="confirm">Подтвердить выбранную пару / группу</button><button @click="markNew">Это новая позиция</button></div>
     </template>
     <div v-else class="lex-actions"><button v-if="!currentGroup?.next.length" @click="markRemoved">Подтвердить удаление</button><button v-if="currentGroup?.next.length" @click="showOld=false;selectRow(currentGroup.next[0]!)">Открыть новую позицию пары</button><p v-else>Чтобы связать с новой строкой, выберите её слева в списке новых позиций и найдите эту исходную строку.</p></div>
    </div><p v-else>Выберите позицию для проверки.</p>
   </div>
   <div class="lex-actions"><button class="lex-primary" @click="makeReport">Построить отчёт</button><small>Неподтверждённые соответствия будут явно отмечены в предварительном отчёте.</small></div>
  </fieldset>
  <p v-if="stage==='report'" class="lex-notice">Отчёт ниже. Для исправления пары вернитесь на шаг «Позиции». Изменения решений сбрасывают прежний результат.</p>
 </section>
</template>
