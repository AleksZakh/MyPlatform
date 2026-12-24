<script setup lang="ts">
import {ref,computed,watch,onMounted,onBeforeUnmount} from 'vue';
import TripDateInput from '../trips/TripDateInput.vue';
import {plansWeek,parsePlansPeriod,type PlansPeriodMode} from '~~/shared/utils/diagnostic-plans-period';
import {onWorkChange,publishWorkChange} from '~/composables/diagnostic/workChanges';
import WorkFromList from '../contracts/WorkFromList.vue';
import PlanEditor from './PlanEditor.vue';
import ProgressPanel from './ProgressPanel.vue';
import ReportsPanel from './ReportsPanel.vue';
import WorkStatusIcon from '../contracts/WorkStatusIcon.vue';
import WorkStatusLegend from '../contracts/WorkStatusLegend.vue';
import {regionalCenterCode} from '~~/shared/utils/diagnostic-regional-center';
import type {EmployeePlansResult,PlanWorkRow} from '~~/shared/types/diagnostic-plans';
import {calendarShortName} from '~~/shared/utils/diagnostic-calendar';
import {tripToday} from '~~/shared/utils/diagnostic-trip-lifecycle';
import {tripDay,tripDateLabel} from '~~/shared/utils/diagnostic-trips';
import DiagnosticModuleTabs from '../DiagnosticModuleTabs.vue';
const section=ref<'plans'|'reports'|'progress'>('plans');
const auditing=ref(false);
const openedWork=ref<PlanWorkRow|null>(null),canEditWork=ref(false);
const editAccessCheck = ref<'loading' | 'done' | 'error'>('loading');
onMounted(async () => {
  try {
    const check = await $fetch<{allowed:boolean}>('/api/access/check', {
      query: {resource: 'diagnostic.contracts', action: 'UPDATE'},
    });
    canEditWork.value = check.allowed;
    editAccessCheck.value = 'done';
  } catch {
    editAccessCheck.value = 'error';
  }
});
const planning=ref(false),canPlan=ref(false),planNotice=ref('');
onMounted(async()=>{try{canPlan.value=(await $fetch<{allowed:boolean}>('/api/access/check',{query:{resource:'diagnostic.contracts',action:'CREATE'}})).allowed;}catch{canPlan.value=false;}});
function planSaved(person:number){
 planning.value=false;planNotice.value='Работы сохранены в плане.';
 if(employee.value==='all'||employee.value===String(person)||employee.value==='me'&&data.value?.currentUser.id===person)refresh();
 else employee.value=String(person);
}
const tab=ref<'staff'|'external'>('staff');
const week=plansWeek(),filtersOpen=ref(false),periodMode=ref<PlansPeriodMode>('worklist'),dateFrom=ref(week.from),dateTo=ref(week.to),draftMode=ref<PlansPeriodMode>('worklist'),draftFrom=ref(week.from),draftTo=ref(week.to),filterError=ref('');
const filterTitle=computed(()=>periodMode.value==='worklist'?'Текущая неделя, будущие и незакрытые работы':periodMode.value==='all'?'Все даты':`${tripDateLabel(dateFrom.value)} — ${tripDateLabel(dateTo.value)}`);
function applyPeriod(){try{parsePlansPeriod({periodMode:draftMode.value,from:draftFrom.value,to:draftTo.value});}catch(e){filterError.value=(e as Error).message;return;}filterError.value='';periodMode.value=draftMode.value;dateFrom.value=draftFrom.value;dateTo.value=draftTo.value;refresh();}
function resetPeriod(){const w=plansWeek();draftMode.value='worklist';draftFrom.value=w.from;draftTo.value=w.to;applyPeriod();}
const centerTitle=(r:PlanWorkRow)=>[r.regionalCenter,({database:'Подразделение учётной записи Space',ad:'Подразделение из AD',missing:'Подразделение не указано',unavailable:'Не удалось получить подразделение из AD'}[r.regionalCenterSource])].filter(Boolean).join(' · ');
const employee=ref('me'),search=ref(''),page=ref(1),data=ref<EmployeePlansResult|null>(null),busy=ref(false),error=ref('');
let generation=0,timer:ReturnType<typeof setTimeout>|undefined,controller:AbortController|undefined;
const cursors=ref<(string|null)[]>([null]);
const pages=computed(()=>Math.max(1,Math.ceil((data.value?.total||0)/(data.value?.pageSize||200))));
const summaryReady=computed(()=>!busy.value&&!error.value&&!!data.value);
const summaryTitle=computed(()=>{const h=data.value?.hoursSummary;if(!h)return 'Итог ещё не загружен';return ['Количество и сумма часов по всем отобранным строкам, включая другие страницы. В сумме используется план; если плановых часов нет — факт.',h.missing?`Без указанных часов: ${h.missing}. Сумма неполная.`:'',h.shared?`Строк с общими часами нескольких исполнителей: ${h.shared}. Эти значения не разделены между участниками.`:'',h.estimated?`Строк с расчётными часами поездок: ${h.estimated}.`:'',h.factOnly?`Строк с фактом вместо плана: ${h.factOnly}.`:''].filter(Boolean).join(' ');});
const summaryHours=computed(()=>{const h=data.value?.hoursSummary;return h?h.hours.replace('.',',')+(h.missing||h.shared?' *':h.estimated?' ≈':''):'—';});
const canDelete=ref(false), editingRow=ref(false), mutating=ref(false), actionError=ref('');
const selected=ref(new Set<string>()), anchor=ref('');
const factStart=ref(''), factFinish=ref(''), totalHours=ref('');
const selectedRows=computed(()=>(data.value?.rows??[]).filter(r=>selected.value.has(r.key)));
const selectedEmployee=computed(()=>employee.value==='me'?data.value?.currentUser.id:employee.value==='all'?undefined:Number(employee.value));
const completionBlock = computed(() => {
  if (tab.value !== 'staff') return 'Откройте список работ сотрудников.';
  if (busy.value || mutating.value) return 'Дождитесь окончания операции.';
  if (error.value) return 'Обновите список работ.';
  if (!selectedEmployee.value) return 'Для завершения выберите «Мои работы» или одного сотрудника над таблицей.';
  if (!selectedRows.value.length) return 'Выберите работу на текущей странице.';
  if (editAccessCheck.value === 'loading') return 'Проверяются права на изменение работ.';
  if (editAccessCheck.value === 'error') return 'Не удалось проверить права. Обновите страницу.';
  if (!canEditWork.value) return 'Для завершения требуется право «Изменение» на ресурс «Договоры» ОДИС.';
  if (selectedRows.value.some(r => r.employeeId !== selectedEmployee.value))
    return 'Выберите работы одного сотрудника.';
  if (selectedRows.value.some(r => r.kind === 'trip' || r.tripManaged))
    return 'Командировки и связанные с ними работы завершаются в разделе «Командировки».';
  const blocked = selectedRows.value.find(r => r.completionBlock !== null);
  if (blocked) return `«${blocked.name}». ${blocked.completionBlock ?? 'Обновите список работ.'}`;
  return '';
});
const eligible = computed(() => completionBlock.value === '');
const manual=computed(()=>!!(factStart.value||factFinish.value||totalHours.value));
const completionHint=computed(()=>{
  if (completionBlock.value) return completionBlock.value;
  if (!manual.value) {
    const today = tripToday();
    if (selectedRows.value.some(r => !r.planStart || !r.planFinish || r.planFinish < r.planStart || r.planFinish > today || r.planHours == null))
      return 'Укажите фактические даты и общее время для выбранных работ.';
    return 'Будут использованы плановые даты и часы каждой работы.';
  }
  return 'Общее время будет разделено поровну между выбранными работами.';
});
function resetSelection(){
  selected.value=new Set();anchor.value='';factStart.value='';factFinish.value='';totalHours.value='';actionError.value='';
}
function selectRow(row:PlanWorkRow,event:MouseEvent|KeyboardEvent){
  if(mutating.value)return;
  const additive=event.ctrlKey||event.metaKey;
  const next=additive?new Set(selected.value):new Set<string>();
  const rows=data.value?.rows??[];
  const first=rows.findIndex(r=>r.key===anchor.value);
  if(event.shiftKey && first>=0){
    const end=rows.findIndex(r=>r.key===row.key);
    rows.slice(Math.min(first,end),Math.max(first,end)+1).forEach(r=>next.add(r.key));
  }else{
    if(additive&&next.has(row.key))next.delete(row.key);else next.add(row.key);
    anchor.value=row.key;
  }
  selected.value=next;actionError.value='';planNotice.value='';
}
function openRow(row:PlanWorkRow,edit=false){if(mutating.value)return;editingRow.value=edit;openedWork.value=row;}
const writeOptions={headers:{'x-space-diagnostic':'1'},retry:0 as const};
async function complete(){
  if(!eligible.value)return;
  if(manual.value && (!tripDay(factStart.value)||!tripDay(factFinish.value)||factStart.value>factFinish.value||factFinish.value>tripToday()||!/^\d{1,10}([.,]\d{1,4})?$/.test(totalHours.value.trim()))){
    actionError.value='Заполните обе фактические даты по порядку, не позднее сегодняшнего дня, и общее время. Для закрытия по плану очистите все три поля.'; return;
  }
  const rows=selectedRows.value.map(({kind,id,contractId,version})=>({kind,id,contractId,version}));
  actionError.value='';mutating.value=true;
  try{
    const result=await $fetch<{count:number}>('/api/diagnostic/plans/complete',{...writeOptions,method:'POST',
      body:{rows,employeeId:selectedEmployee.value,start:factStart.value,finish:factFinish.value,hours:totalHours.value.trim()}});
    planNotice.value='Завершено работ: '+result.count+'.';publishWorkChange();
  }catch(e:any){actionError.value=e?.data?.message||'Не удалось завершить выбранные работы.';}
  finally{mutating.value=false;}
}
async function removeRow(row:PlanWorkRow){
  if(!canDelete.value || row.tripManaged || mutating.value)return;
  const trip=row.kind==='trip';
  const prompt=trip?'Удалить командировку и связанные с ней работы для всех участников?':'Удалить эту работу из договора и списков всех её исполнителей?';
  if(!window.confirm(prompt+'\n'+row.contractNumber+' · '+row.name))return;
  mutating.value=true;actionError.value='';
  try{
    await $fetch(trip?'/api/diagnostic/trips/'+row.id:`/api/diagnostic/contracts/${row.contractId}/assignments/${row.kind}/${row.id}`,
      {...writeOptions,method:'DELETE',body:{version:row.version,confirmed:true}});
    planNotice.value=trip?'Командировка удалена.':'Работа удалена.';publishWorkChange();
  }catch(e:any){actionError.value=e?.data?.message||'Не удалось удалить запись.';}
  finally{mutating.value=false;}
}
onMounted(async()=>{try{canDelete.value=(await $fetch<{allowed:boolean}>('/api/access/check',{query:{resource:'diagnostic.contracts',action:'DELETE'}})).allowed;}catch{canDelete.value=false;}});

function cancelCurrent(){resetSelection();generation++;controller?.abort();clearTimeout(timer);}
function pause(signal:AbortSignal){return new Promise<void>((resolve,reject)=>{const abort=()=>{clearTimeout(t);reject(new Error('Отменено'));};const t=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},1000);signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();});}
async function load(){
 if(section.value!=='plans'||tab.value!=='staff')return;cancelCurrent();const g=generation,c=new AbortController();controller=c;busy.value=true;error.value='';
 const query={...(auditing.value?{audit:"1"}:{}),employee:employee.value,search:search.value,page:page.value,periodMode:periodMode.value,...(periodMode.value==='period'?{from:dateFrom.value,to:dateTo.value}:{}),...(cursors.value[page.value-1]?{cursor:cursors.value[page.value-1]}:{})};
 try{let result:EmployeePlansResult|undefined;for(let attempt=0;attempt<16;attempt++){try{result=await $fetch<EmployeePlansResult>('/api/diagnostic/plans',{query,signal:c.signal,retry:0});break;}catch(e:any){if(c.signal.aborted)throw e;if(e?.data?.data?.code!=='PLANS_BUSY'||attempt===15)throw e;await pause(c.signal);}}
  if(g!==generation)return;
  if(!result || !Array.isArray(result.rows) || !Array.isArray(result.employees)
      || !Number.isSafeInteger(result.total) || result.total<result.rows.length
      || (query.page===1 && result.total>0 && !result.rows.length)
      || result.selection!==query.employee)throw Error('Сервер вернул некорректный ответ при загрузке списка работ.');
  data.value=result;cursors.value[page.value]=result.nextCursor;cursors.value.length=page.value+1;
 }catch(e:any){if(g===generation&&!c.signal.aborted)error.value=e?.data?.message||e?.message||'Не удалось загрузить работы.';}
 finally{if(g===generation)busy.value=false;}
}
function schedule(delay=150){cancelCurrent();busy.value=true;error.value='';timer=setTimeout(()=>void load(),delay);}
function resetPage(){cursors.value=[null];page.value=1;}
function refresh(){resetPage();void load();}
function nextPage(){if(!data.value?.nextCursor||busy.value)return;cursors.value[page.value]=data.value.nextCursor;page.value++;void load();}
function previousPage(){if(page.value<=1||busy.value)return;page.value--;void load();}
watch(employee,()=>{resetPage();schedule();});watch(search,()=>{resetPage();schedule(300);});
watch(tab,()=>{cancelCurrent();busy.value=false;if(tab.value==='staff')refresh();});
watch(section,()=>{cancelCurrent();busy.value=false;if(section.value==='plans')refresh();});
onWorkChange(refresh);
onMounted(load);onBeforeUnmount(cancelCurrent);
const period=(a:string|null,b:string|null)=>a||b?`${tripDateLabel(a)} — ${tripDateLabel(b)}`:'—';
const rowPeriod=(r:PlanWorkRow)=>period(r.planStart||r.planFinish?r.planStart:r.factStart,r.planStart||r.planFinish?r.planFinish:r.factFinish);
const periodTitle=(r:PlanWorkRow)=>`План: ${period(r.planStart,r.planFinish)}. Факт: ${period(r.factStart,r.factFinish)}`;
const hourTitle=(r:PlanWorkRow)=>`План: ${r.planHours??'—'} чел·ч; факт: ${r.factHours??'—'} чел·ч.${r.planShared||r.factShared?' Общие часы нескольких исполнителей.':''}${r.planEstimated?' План рассчитан: дни поездки × 8.':''}`;

const tabs=[{id:'staff',label:'Список работ'},{id:'external',label:'Работы внешних исполнителей'}] as const;
function moveTab(event:KeyboardEvent){tab.value=tab.value==='staff'?'external':'staff';(event.currentTarget as HTMLElement).parentElement?.querySelector<HTMLButtonElement>(`#odis-plans-tab-${tab.value}`)?.focus();}
</script>
<template>
 <section class="odis-plans">
  <WorkFromList v-if="openedWork" :key="openedWork.key" :source="openedWork" :start-editing="editingRow" :can-edit="canEditWork" :employees="data?.employees??[]" @close="openedWork=null"/>
  <PlanEditor v-if="planning" :initial-employee-id="selectedEmployee" @close="planning=false" @saved="planSaved"/><p v-if="planNotice && section==='plans'" role="status">{{planNotice}}</p>
  <DiagnosticModuleTabs active="plans"><label v-if="section==='plans'" class="opr-search"><Icon name="lucide:search" aria-hidden="true"/><input v-model="search" type="search" placeholder="Работа, договор, ФИО, ИССО" aria-label="Поиск работ" :disabled="tab!=='staff'"/></label></DiagnosticModuleTabs>
  <header class="opr-title"><h1>Планы и отчёты</h1></header>
  <div class="opr-layout">
   <nav class="opr-sections" aria-label="Подразделы планов и отчётов">
    <button type="button" :aria-current="section==='plans'?'page':undefined" @click="section='plans'">
     <Icon name="streamline-freehand-color:paragraphs-bullets" mode="svg" size="28" aria-hidden="true"/>
     <span>Планы</span>
    </button>
    <button type="button" :aria-current="section==='reports'?'page':undefined" @click="section='reports'">
     <Icon name="streamline-freehand-color:apps-monitor-graph-line" mode="svg" size="28" aria-hidden="true"/>
     <span>Отчёты</span>
    </button>
    <button type="button" :aria-current="section==='progress'?'page':undefined" @click="section='progress'">
     <Icon name="streamline-freehand-color:presentation-projector-screen-budget-analytics" mode="svg" size="28" aria-hidden="true"/>
     <span>Ход работ</span>
    </button>
   </nav>
   <ReportsPanel v-if="section==='reports'"/>
   <ProgressPanel v-else-if="section==='progress'"/>
   <div v-else class="opr-content">
    <div class="opr-topline">
     <div class="opr-tabs" role="tablist" aria-label="Планы работ">
      <button v-for="item in tabs" :id="`odis-plans-tab-${item.id}`" :key="item.id" type="button" role="tab" :aria-selected="tab===item.id" aria-controls="odis-plans-panel" :tabindex="tab===item.id?0:-1" @click="tab=item.id" @keydown.right.prevent="moveTab" @keydown.left.prevent="moveTab">{{item.label}}</button>
     </div>
     <button class="opr-button opr-plan-button" type="button" :disabled="!canPlan||tab!=='staff'" @click="planNotice='';planning=true"><Icon name="lucide:calendar-plus" aria-hidden="true"/>Запланировать работы</button>
    </div>
    <div id="odis-plans-panel" class="opr-panel" role="tabpanel" :aria-labelledby="`odis-plans-tab-${tab}`" tabindex="0">
     <div class="opr-toolbar">
      <div class="opr-list-heading"><h2>{{tab==='staff'?'Перечень работ':'Работы внешних исполнителей'}}<span v-if="tab==='staff'" class="opr-totals" :title="summaryTitle" aria-live="polite"><span aria-label="Всего работ">({{summaryReady?data?.total:'—'}})</span><span aria-label="Всего человеко-часов">({{summaryReady?summaryHours:'—'}} чел·ч)</span></span></h2><button class="opr-button opr-filter" type="button" :disabled="tab!=='staff'" aria-label="Фильтры списка работ" :title="filterTitle" :aria-expanded="filtersOpen" aria-controls="odis-plans-date-filters" @click="filtersOpen=!filtersOpen"><Icon name="lucide:filter" aria-hidden="true"/></button><button v-if="tab==='staff'" class="opr-button opr-refresh" type="button" :disabled="busy" @click="refresh">Обновить</button><WorkStatusLegend v-if="tab==='staff'" class="opr-status-legend" :unknown="data?.rows.some(r=>r.status==='unknown')"/></div>
      <label class="opr-employee"><span>{{tab==='staff'?'Сотрудник':'Исполнитель'}}</span><select v-if="tab==='staff'" v-model="employee" aria-label="Сотрудник" :title="data?.warning||''"><option value="me">Мои работы{{data?.currentUser.name?' · '+calendarShortName(data.currentUser.name):''}}</option><option value="all">Все сотрудники</option><option v-for="person in data?.employees" :key="person.id" :value="String(person.id)">{{person.name}}</option></select><select v-else disabled aria-label="Внешний исполнитель"><option>Не выбран</option></select></label>
      <div class="opr-completion">
       <span>Факт. даты</span>
       <TripDateInput v-model="factStart" label="Фактическая дата начала" :disabled="!eligible"/>
       <TripDateInput v-model="factFinish" label="Фактическая дата окончания" :disabled="!eligible"/>
       <label class="opr-hours">Затр. время, чел·ч<input v-model="totalHours" type="text" inputmode="decimal" aria-label="Общее фактическое время" :disabled="!eligible"/></label>
       <button class="opr-button" type="button" :disabled="!eligible" :title="completionHint" @click="complete"><Icon name="lucide:clipboard-check" aria-hidden="true"/>Завершить</button>
      </div>
     </div>
     <p v-if="tab==='staff' && (selected.size || (summaryReady && data?.rows.length))" class="opr-selection-info" role="status"><template v-if="selected.size">Выбрано: {{selected.size}}. </template>{{completionHint}}</p>
     <p v-if="actionError" class="opr-error" role="alert">{{actionError}}</p>
     <form v-if="tab==='staff'&&filtersOpen" id="odis-plans-date-filters" class="opr-date-filters" @submit.prevent="applyPeriod">
      <label>Период<select v-model="draftMode" aria-label="Режим периода"><option value="worklist">Текущая неделя, будущие и незакрытые</option><option value="period">Выбранный период</option><option value="all">Все даты</option></select></label>
      <label v-if="draftMode==='period'">С<TripDateInput v-model="draftFrom" label="Начало периода"/></label><label v-if="draftMode==='period'">По<TripDateInput v-model="draftTo" label="Конец периода"/></label>
      <button class="opr-button" type="submit">Применить</button><button class="opr-button" type="button" @click="resetPeriod">По умолчанию</button>
      <span class="opr-period-explanation">{{draftMode==='worklist'?'Неделя — с понедельника по воскресенье. Незакрытые работы без дат также включены.':draftMode==='period'?'Все статусы. Пересечение выбранного периода с датами плана или факта.':'Все сохранённые назначения независимо от дат и статуса.'}}</span>
      <label><span>Диагностика выборки</span><input v-model="auditing" type="checkbox" @change="refresh"/></label>
      <p v-if="filterError" class="opr-filter-error" role="alert">{{filterError}}</p>
     </form>
     <section v-if="tab==='staff' && auditing && summaryReady && data?.audit" class="opr-audit" aria-label="Проверка выборки">
      <strong>{{ !data.audit.eligible ? 'Выборка остановлена при проверке состава ОДИС' : data.audit.sources.reduce((n,s)=>n+s.accepted,0)===data.total ? 'Сумма по источникам совпадает с итогом списка' : 'Расхождение между источниками и итогом списка' }}</strong>
      <p>Первая колонка счётчиков показывает записи после условий БД. Следующие колонки показывают назначения сотрудникам. Одна запись может дать несколько назначений.</p>
      <table><thead><tr><th>Источник и условия БД</th><th>Из БД</th><th>По исполнителю</th><th>После поиска</th><th>После периода</th></tr></thead>
      <tbody><tr v-for="s in data.audit.sources" :key="s.model"><td><details><summary>{{ s.table }}</summary><pre>{{ s.where }}</pre></details></td><td>{{ s.read }}</td><td>{{ s.assigned }}</td><td>{{ s.searched }}</td><td><meter min="0" :max="Math.max(1,s.assigned)" :value="s.accepted"></meter> {{ s.accepted }}</td></tr></tbody></table>
      <p v-for="c in data.audit.controls" :key="c.start">ДСиР-2025-478 · АИС ИССО-Н. Внесение данных · {{tripDateLabel(c.start)}} — {{tripDateLabel(c.finish)}} · 2 ч. <b>{{c.accepted===1?'Найдена':c.accepted>1?'Найдено несколько совпадений':c.searched?'Исключена периодом':c.assigned?'Исключена поиском':'Совпадений среди назначений нет'}}</b></p>
      <details><summary>Применённые параметры</summary><pre>{{ JSON.stringify({employee:data.selection,search,period:data.period},null,2) }}</pre></details>
     </section>
     <p v-if="tab==='staff'&&error" class="opr-error" role="alert">{{error}} <button class="opr-button" @click="load">Повторить</button></p>
     <div class="opr-table-scroll" role="region" aria-label="Таблица планов" :aria-busy="busy" tabindex="0">
      <table>
       <caption class="opr-sr-only">{{tab==='staff'?'Планы сотрудников. Ctrl — выбрать отдельные работы, Shift — диапазон.':'Планы внешних исполнителей'}}</caption>
       <colgroup><col class="opr-col-status"/><col class="opr-col-regional"/><col class="opr-col-person"/><col class="opr-col-contract"/><col class="opr-col-type"/><col class="opr-col-code"/><col class="opr-col-location"/><col class="opr-col-work"/><col class="opr-col-time"/><col class="opr-col-period"/><col class="opr-col-note"/><col class="opr-col-marker"/><col class="opr-col-actions"/></colgroup>
       <thead><tr><th scope="col" class="opr-center">Статус</th><th scope="col">Р/Ц</th><th scope="col">{{tab==='staff'?'ФИО':'Исполнитель'}}</th><th scope="col">№ договора</th><th scope="col">Тип</th><th scope="col">Код ИССО</th><th scope="col">км+м</th><th scope="col">Название работ</th><th scope="col" aria-label="Трудоёмкость, человеко-часы" title="Трудоёмкость, чел·ч"><Icon name="lucide:timer" aria-hidden="true"/></th><th scope="col">Срок выполнения</th><th scope="col">Примечания</th><th scope="col" aria-label="Отметка" title="Отметка"><svg class="opr-marker-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="m12 3 9 9-9 9-9-9 9-9Z"/><path d="M12 8v5m0 3h.01"/></svg></th><th scope="col" class="opr-center" aria-label="Действия">Действия</th></tr></thead>
       <tbody>
        <tr v-if="tab==='external'"><td colspan="13" class="opr-empty"><p>Список внешних исполнителей пока недоступен.</p></td></tr>
        <tr v-else-if="busy"><td colspan="13" class="opr-empty" role="status">Загрузка работ…</td></tr>
        <tr v-else-if="error"><td colspan="13" class="opr-empty">Не удалось загрузить список работ.</td></tr>
        <template v-else>
         <tr v-for="row in data?.rows" :key="row.key" class="opr-work-row" tabindex="0" :class="{'opr-selected':selected.has(row.key)}" :aria-selected="selected.has(row.key)" @click="selectRow(row,$event)" @keydown.space.self.prevent="selectRow(row,$event)" @dblclick="openRow(row)" @keydown.enter.self.prevent="openRow(row)">
          <td class="opr-center"><WorkStatusIcon :status="row.status"/></td><td :title="centerTitle(row)">{{regionalCenterCode(row.regionalCenter)}}</td><td :title="row.employeeName">{{calendarShortName(row.employeeName)}}</td><td>{{row.contractNumber}}</td><td>{{row.documentType}}</td><td>{{row.structureCode||'—'}}</td><td>{{row.location||'—'}}</td><td class="opr-work-name" :title="row.name">{{row.name}}</td>
          <td :title="hourTitle(row)">{{row.planHours===null&&row.factHours!==null?'Ф: ':''}}{{row.planHours??row.factHours??'—'}}{{row.planShared||row.planHours===null&&row.factShared?' *':row.planEstimated?' ≈':''}}</td>
          <td :title="periodTitle(row)">{{row.planStart||row.planFinish?'':row.factStart||row.factFinish?'Ф: ':''}}{{rowPeriod(row)}}</td><td class="opr-work-note" :title="row.note">{{row.note||'—'}}</td>
          <td class="opr-center"><span v-if="row.warning" class="opr-data-warning" :title="row.warning" aria-label="Есть замечание к работе">!</span><span v-else>—</span></td>
          <td class="opr-center opr-actions" @click.stop @dblclick.stop>
           <button type="button" title="Редактировать" :aria-label="'Редактировать: '+row.name" :disabled="mutating||!canEditWork||row.tripManaged||(row.kind==='trip'&&row.status==='completed')" @click="openRow(row,true)"><Icon name="lucide:square-pen"/></button>
           <button type="button" title="Удалить" :aria-label="'Удалить: '+row.name" :disabled="mutating||!canDelete||row.tripManaged" @click="removeRow(row)"><Icon name="lucide:trash-2"/></button>
          </td>
         </tr>
         <tr v-if="data && !data.rows.length"><td colspan="13" class="opr-empty"><p>{{search?'По вашему запросу ничего не найдено.':'Для выбранного сотрудника работы не найдены.'}}</p></td></tr>
        </template>
       </tbody>
      </table>
     </div>
     <div v-if="tab==='staff'" class="opr-results"><span>Строк: {{summaryReady?data?.total:'—'}}</span><div><button class="opr-button" :disabled="busy||!!error||(data?.page??1)<=1" @click="previousPage">Назад</button><span>{{page}} / {{pages}}</span><button class="opr-button" :disabled="busy||!!error||!data?.nextCursor" @click="nextPage">Далее</button></div></div>
     <div v-if="tab==='staff'&&data&&!error" class="opr-list-notes"><p>* — общие часы; ≈ — расчётный план поездки; Ф — фактические данные. Подробности — при наведении на часы и срок.</p><p v-if="data.unresolvedWorks">В общем перечне есть работы с незаполненными или неоднозначными исполнителями: {{data.unresolvedWorks}}. Такие назначения требуют уточнения.</p><p v-if="data.unlinkedTravelWorks">Выездов без подтверждённой связи с командировкой: {{data.unlinkedTravelWorks}}. Они показаны отдельно.</p></div>
    </div>
   </div>
  </div>
 </section>
</template>
<style src="~/assets/css/diagnostic-plans.css"></style>

<style scoped>
.opr-audit{padding:8px 12px;max-height:32vh;overflow:auto;background:var(--opr-panel);color:var(--opr-text);flex:none}
.opr-audit table{border-collapse:collapse}.opr-audit th,.opr-audit td{padding:3px 10px;text-align:left;border:1px solid var(--opr-line)}
.opr-audit summary{cursor:pointer}.opr-audit meter{width:64px}.opr-audit p{margin:4px 0}
</style>
