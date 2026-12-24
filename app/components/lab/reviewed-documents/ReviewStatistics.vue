<script setup lang="ts">
import {useReviewFeedback} from './reviewFeedback'
const {notify,errors}=useReviewFeedback()
import {reportGroups,defaultReportPeriod,reportDate,type ReviewReport,type ReportGroupKey} from '~~/shared/lab-reviewed-documents/reporting';
import {downloadReviewWorkbook} from '~~/app/utils/rrd-download';
import ObjectCard from './ObjectCard.vue';
import ReviewDialogHead from './ReviewDialogHead.vue';
const emit=defineEmits<{close:[];changed:[]}>();
const section=ref<'review'|'objects'>('review'), visited=ref(false), stale=ref(false);
const { expanded } = useRecordWindow();
function openSection(next:'review'|'objects'){
  if(next!==section.value)notify(next==='objects'?'Карточки объектов':'Статистика рассмотрения документации','','info');
  section.value=next;
  if(next==='objects')visited.value=true;
  if(next==='review'&&stale.value){stale.value=false;void load();}
}
function changed(){stale.value=true;emit('changed');}
const period=ref(defaultReportPeriod()),report=ref<ReviewReport|null>(null),busy=ref(false),exporting=ref(false),error=ref(''),group=ref<ReportGroupKey>('types'),page=ref(1),search=ref('');let generation=0;
const keys=Object.keys(reportGroups) as ReportGroupKey[];
const valid=computed(()=>!!period.value.dateFrom&&!!period.value.dateTo&&period.value.dateFrom<=period.value.dateTo);
const current=computed(()=>!!report.value&&report.value.period.dateFrom===period.value.dateFrom&&report.value.period.dateTo===period.value.dateTo);
const filtered=computed(()=>(report.value?.groups[group.value]||[]).filter(r=>r.name.toLocaleLowerCase('ru').includes(search.value.trim().toLocaleLowerCase('ru'))));
const pages=computed(()=>Math.max(1,Math.ceil(filtered.value.length/25))),rows=computed(()=>filtered.value.slice((page.value-1)*25,page.value*25));
const chart=computed(()=>report.value?.groups[group.value].slice(0,12)||[]),max=computed(()=>Math.max(1,...chart.value.map(r=>r.documents)));
const components=computed(()=>group.value==='materials'||group.value==='manufacturers');
function msg(e:any){return e?.data?.data?.message||e?.data?.message||e?.message||'Операция не выполнена.';}
async function load(){if(!valid.value||busy.value||exporting.value)return;const g=++generation;busy.value=true;error.value='';report.value=null;const query={...period.value};try{const r=await $fetch<ReviewReport>('/api/lab/reviewed-documents/analytics',{query,retry:0});if(g===generation){report.value=r;page.value=1;if(section.value==='review')notify('Статистика сформирована','Документов '+r.totals.documents);}}catch(e){if(g===generation)error.value=msg(e);}finally{if(g===generation)busy.value=false;}}
function thisYear(){period.value=defaultReportPeriod();void load();}
async function exportReport(){if(!current.value||busy.value||exporting.value||!report.value)return;exporting.value=true;error.value='';const p={...report.value.period};try{await downloadReviewWorkbook({kind:'statistics',...p},`Space-RRD-statistics-${p.dateFrom}-${p.dateTo}.xlsx`);notify('Статистика выгружена в Excel');}catch(e){error.value=msg(e);}finally{exporting.value=false;}}
watch([group,search],()=>{page.value=1;});onMounted(()=>{void load();});onBeforeUnmount(()=>{generation++;});

errors(()=>error.value)
</script>
<template>
 <UModal :open="true" :fullscreen="expanded" :dismissible="false" :close="false" title="Статистика"
   :ui="{content:'space-lab-dialog flex flex-col overflow-hidden '+(expanded?'w-screen max-w-none h-dvh max-h-dvh':'w-[96vw] sm:max-w-[1560px] h-[92dvh] max-h-[96dvh]'),body:'min-h-0 flex-1 flex flex-col min-w-0 w-full overflow-hidden p-0 sm:p-0',header:'shrink-0',footer:'shrink-0'}">
  <template #header><ReviewDialogHead title="Статистика" icon="streamline-freehand-color:trading-graph" :expanded="expanded" @toggle-size="expanded=!expanded" @close="emit('close')"/></template>
  <template #body>
   <div class="rrd-report-shell">
    <nav class="rrd-stat-nav" aria-label="Разделы статистики">
     <button :aria-pressed="section==='review'" @click="openSection('review')"><Icon name="streamline-freehand-color:trading-graph" size="22"/>Статистика рассмотрения документации</button>
     <button :aria-pressed="section==='objects'" @click="openSection('objects')"><Icon name="streamline-freehand-color:office-business-card" size="22"/>Карточки объектов</button>
    </nav>
    <div v-if="visited" v-show="section==='objects'" class="rrd-card-host"><ObjectCard dialog @changed="changed"/></div>
    <div v-show="section==='review'" class="rrd-report">
   <form class="report-period" @submit.prevent="load"><label>Дата Входящего письма: с<input v-model="period.dateFrom" type="date" required :disabled="busy||exporting"/></label><label>По (включительно)<input v-model="period.dateTo" type="date" required :min="period.dateFrom" :disabled="busy||exporting"/></label><UButton type="submit" icon="lucide:refresh-cw" :loading="busy" :disabled="!valid||busy||exporting">Сформировать</UButton><UButton type="button" color="neutral" variant="outline" :disabled="busy||exporting" @click="thisYear">Текущий год</UButton></form>
   <p class="report-muted">Учитываются действующие записи по дате входящего письма. Повторные рассмотрения — отдельные документы; архив исключён.</p>
   <p v-if="error" class="text-red-600 dark:text-red-400" role="alert">{{error}}</p><p v-if="busy" role="status">Формирование статистики…</p>
   <template v-if="report&&current">
    <div class="report-cards"><div><span>Поступивших документов</span><strong>{{report.totals.documents}}</strong></div><div><span>Рекомендовано</span><strong class="text-green-700 dark:text-green-400">{{report.totals.recommended}}</strong></div><div><span>Не рекомендовано</span><strong class="text-red-600 dark:text-red-400">{{report.totals.notRecommended}}</strong></div><div><span>Доля рекомендованных</span><strong>{{report.totals.documents?(100*report.totals.recommended/report.totals.documents).toFixed(1).replace('.',',')+'%':'—'}}</strong></div></div>
    <div class="report-tabs"><UButton v-for="k in keys" :key="k" size="sm" :color="group===k?'primary':'neutral'" :variant="group===k?'solid':'outline'" @click="group=k;search=''">{{reportGroups[k]}}</UButton></div>
    <p v-if="components" class="report-muted">Документ учитывается один раз в каждой категории. «Строк состава» — фактическое число упоминаний; суммы по категориям могут превышать число документов.</p><p v-else-if="group==='reviewers'" class="report-muted">Документ с несколькими проверяющими учитывается у каждого из них.</p>
    <div v-if="chart.length" class="report-chart" :aria-label="'Диаграмма: '+reportGroups[group]"><div v-for="r in chart" :key="r.key" class="report-bar-row"><span :title="r.name">{{r.name}}</span><div class="report-bar-track"><div class="report-bar-good" :style="{width:(r.recommended/max*100)+'%'}"/><div class="report-bar-bad" :style="{width:(r.notRecommended/max*100)+'%'}"/></div><strong>{{r.documents}}</strong></div><p class="report-muted">{{chart.length<report.groups[group].length?'Показаны первые 12 позиций; полный перечень ниже. ':''}}<span class="text-green-700 dark:text-green-400">■ Рекомендовано</span> · <span class="text-red-600 dark:text-red-400">■ Не рекомендовано</span></p></div>
    <input v-model="search" class="report-search" placeholder="Поиск в текущем разрезе…" aria-label="Поиск в статистике"/>
    <div class="report-table"><table><thead><tr><th>Наименование</th><th>Документов</th><th>Рекомендовано</th><th>Не рекомендовано</th><th v-if="components">Строк состава</th></tr></thead><tbody><tr v-for="r in rows" :key="r.key"><td>{{r.name}}</td><td>{{r.documents}}</td><td>{{r.recommended}}</td><td>{{r.notRecommended}}</td><td v-if="components">{{r.components}}</td></tr></tbody></table><p v-if="!rows.length" class="report-muted p-3">Данных за выбранный период нет или поиск не дал результатов.</p></div>
    <div class="report-footer"><span>Позиций: {{filtered.length}}</span><UButton size="xs" variant="outline" :disabled="page<=1" @click="page--">Назад</UButton><span>{{page}} / {{pages}}</span><UButton size="xs" variant="outline" :disabled="page>=pages" @click="page++">Вперёд</UButton></div>
   </template><p v-else-if="report&&!current" class="report-muted">Период изменён. Нажмите «Сформировать».</p>
    </div>
   </div>
  </template>
  <template #footer><div class="report-footer w-full"><UButton v-if="section==='review'" icon="lucide:download" :loading="exporting" :disabled="!current||busy||exporting" @click="exportReport">Excel — все разрезы</UButton><UButton color="neutral" variant="outline" @click="emit('close')">Закрыть</UButton></div></template>
 </UModal>
</template>
<style scoped>
.rrd-report-shell,.rrd-card-host{display:flex;flex-direction:column;width:100%;min-width:0;min-height:0;flex:1}
.rrd-card-host,.rrd-report{width:100%;overflow:auto}
.rrd-report>*{flex-shrink:0}
.rrd-stat-nav{display:flex;gap:20px;padding:0 20px;flex:none;overflow:auto;border-bottom:1px solid var(--ui-border)}
.rrd-stat-nav button{display:flex;align-items:center;gap:7px;cursor:pointer;flex:none;padding:11px 0;border-bottom:3px solid transparent;font-size:14px;font-weight:600}
.rrd-stat-nav button[aria-pressed=true]{color:var(--ui-primary);border-color:currentColor}
@media(max-width:650px){.rrd-stat-nav{padding-inline:10px;gap:10px}.rrd-stat-nav button{flex:1;line-height:1.2;font-size:12px}}

.rrd-report{padding:16px 20px;display:flex;flex-direction:column;gap:12px;color:var(--space-erg-text,var(--ui-text))}.report-period,.report-tabs,.report-footer{display:flex;flex-wrap:wrap;align-items:end;gap:8px}.report-footer{justify-content:flex-end;align-items:center}.report-period label{display:flex;flex-direction:column;gap:4px;font-size:13px}.report-period input,.report-search{background:var(--space-erg-panel,var(--ui-bg));border:1px solid var(--space-erg-line,var(--ui-border));border-radius:5px;padding:6px 9px;color:inherit}.report-muted{color:var(--space-erg-muted,var(--ui-text-muted));font-size:12px}.report-cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.report-cards>div,.report-chart{background:var(--space-erg-raised,var(--ui-bg-elevated));border:1px solid var(--space-erg-line,var(--ui-border));border-radius:6px;padding:10px}.report-cards span{font-size:12px;display:block}.report-cards strong{font-size:24px;font-variant-numeric:tabular-nums}.report-bar-row{display:grid;grid-template-columns:minmax(110px,35%) minmax(0,1fr) 52px;align-items:center;gap:8px;margin:5px 0;font-size:12px}.report-bar-row span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.report-bar-track{display:flex;height:12px;background:var(--space-erg-line,var(--ui-border));border-radius:3px;overflow:hidden}.report-bar-good{background:#36966e}.report-bar-bad{background:#c96161}.report-table{overflow:auto;max-height:48vh;border:1px solid var(--space-erg-line,var(--ui-border));border-radius:6px}.report-table table{border-collapse:collapse;width:100%;font-size:13px}.report-table th,.report-table td{text-align:left;padding:6px 9px;border-bottom:1px solid var(--space-erg-line,var(--ui-border));vertical-align:top}.report-table th{position:sticky;top:0;background:var(--space-erg-raised,var(--ui-bg-elevated));z-index:1}.report-table td:not(:first-child){font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap}@media(max-width:700px){.rrd-report{padding:12px}.report-cards{grid-template-columns:repeat(2,minmax(0,1fr))}.report-bar-row{grid-template-columns: minmax(90px,40%) minmax(0,1fr) 40px}}
</style>
