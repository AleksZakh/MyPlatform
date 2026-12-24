<script setup lang="ts">
import {useReviewFeedback} from './reviewFeedback'
const {notify,errors,notices}=useReviewFeedback()
import ReviewSelect from './ReviewSelect.vue'
import type {FilterTemplate} from '~~/shared/lab-reviewed-documents/filter-template';
import Draggable from 'vuedraggable';
import RegistryText from './RegistryText.vue';
import RegistryHint from './RegistryHint.vue';
import { shortName,reviewerNames,supplierName } from '~~/shared/lab-reviewed-documents/registry';
import ReviewTableSettings from './ReviewTableSettings.vue';
import ReviewExport from './ReviewExport.vue';
import ReviewFilters from './ReviewFilters.vue';
import CreateReview from './CreateReview.vue';
import ReviewDetails from './ReviewDetails.vue';
import TemporaryAccess from './TemporaryAccess.vue';
import ReviewStatistics from './ReviewStatistics.vue';
import {downloadReviewWorkbook} from '~~/app/utils/rrd-download';
import { REVIEWED_DOCUMENTS_TITLE, REVIEWED_DOCUMENT_STATUSES } from '~~/shared/lab-reviewed-documents/catalog';
import {displayRegistryMixture,formatRegistryCreatedAt,registryTableColumns,reorderVisibleRegistryColumns,registryColumns,registryChoiceFields,registryFilterQuery,normalizeRegistryLayout,emptyRegistryFilters,type RegistryColumnKey,type RegistryLayout,type RegistryRow,type RegistryFilters,type RegistryChoices,type RegistryFilterQuery} from '~~/shared/lab-reviewed-documents/registry';
const rows=ref<RegistryRow[]>([]),total=ref(0),page=ref(1),pageSize=ref(25),loading=ref(false),fullView=ref(false),adminView=ref(false),showCreate=ref(false),repeatId=ref<number|null>(null),editId=ref<number|null>(null),detailId=ref<number|null>(null),error=ref(''),notice=ref('');let generation=0;
const detailTab=ref<'main'|'files'>('main');
const showStatistics=ref(false),showExport=ref(false),exporting=ref(false),exportError=ref('');
async function exportRegistry(columnMode:'visible'|'all'){
  if(!fullView.value||loading.value||exporting.value)return;
  exporting.value=true;exportError.value='';notice.value='';
  try{
    const query:Record<string,string>={kind:'registry',...applied.value,search:'',columnMode};
    if(columnMode==='visible')query.columns=columns.value.map(c=>c.key).join(',');
    await downloadReviewWorkbook(query,'Space-RRD-registry.xlsx');
    notice.value='Excel сформирован по применённым фильтрам.';showExport.value=false;
  }catch(e){exportError.value=message(e);}finally{exporting.value=false;}
}
function openDetail(id:number,tab:'main'|'files'='main'){detailTab.value=tab;detailId.value=id;}
const filters=ref<RegistryFilters>(emptyRegistryFilters()),choices=ref<RegistryChoices>({}),applied=ref<RegistryFilterQuery>(emptyRegistryFilters()),showFilters=ref(false);
const layout=ref<RegistryLayout>(normalizeRegistryLayout(null,false)),showSettings=ref(false),layoutBusy=ref(false),layoutError=ref('');const layoutKey=ref('');
const pages=computed(()=>Math.max(1,Math.ceil(total.value/pageSize.value)));
const activeFilters=computed(()=>Object.values(applied.value).filter(Boolean).length);
const filterLabels=Object.fromEntries(registryColumns.map(c=>[c.key,c.label])) as Record<RegistryColumnKey,string>;
const materialLabels=ref<string[]>([]);
function setFilters(next:RegistryFilters,selected:RegistryChoices,names:string[]){
  filters.value=next;choices.value=selected;materialLabels.value=names;
  showFilters.value=false;applyFilters();
}
const resizing=ref<{key:RegistryColumnKey;start:number;initial:number;width:number;pointer:number}|null>(null);
const labels={...filterLabels,materials:'Материалы и производители'};
const columns=computed(()=>{
  const visible=new Map(registryTableColumns(fullView.value,adminView.value).map(c=>[c.key as RegistryColumnKey,c]));
  return layout.value.filter(c=>c.visible&&visible.has(c.key))
    .map(c=>({...c,label:labels[c.key],width:resizing.value?.key===c.key?resizing.value.width:c.width}));
});
const hasCode=computed(()=>columns.value.some(c=>c.key==='code'));
const message=(e:any)=>e?.data?.data?.message||e?.data?.message||e?.message||'Операция не выполнена.';
function restoreLayout(actorId:number,full:boolean,admin:boolean){const key=`space.rrd.registry.v1.${actorId}.${admin?'admin':full?'full':'partial'}`;if(key===layoutKey.value)return;layoutKey.value=key;resizing.value=null;showFilters.value=false;let stored:unknown;try{stored=JSON.parse(localStorage.getItem(key)||(admin?localStorage.getItem(`space.rrd.registry.v1.${actorId}.full`):null)||'null');}catch{}layout.value=normalizeRegistryLayout(stored,full,admin);showSettings.value=false;}
async function load(){const g=++generation;loading.value=true;error.value='';rows.value=[];try{
  const result=await $fetch<{rows:RegistryRow[];total:number;fullView:boolean;adminView:boolean;actorId:number}>('/api/lab/reviewed-documents/records',{query:{page:page.value,pageSize:pageSize.value,...applied.value},retry:0});
  if(g!==generation)return;fullView.value=result.fullView;adminView.value=result.adminView;restoreLayout(result.actorId,result.fullView,result.adminView);total.value=result.total;
  if(page.value>pages.value){page.value=pages.value;void load();return;}rows.value=result.rows;
}catch(e:any){if(g===generation){rows.value=[];total.value=0;error.value=message(e);if([401,403].includes(e?.statusCode||e?.status||e?.response?.status)){fullView.value=false;adminView.value=false;for(const k of ['materials','manufacturers'] as const){filters.value[k]='';applied.value[k]='';delete choices.value[k];delete applied.value[`${k}Choice`];}delete filters.value.materialIds;delete applied.value.materialIds;materialLabels.value=[];showFilters.value=false;showStatistics.value=false;showExport.value=false;layout.value=normalizeRegistryLayout(layout.value,false);layoutKey.value='';showSettings.value=false;showCreate.value=false;repeatId.value=null;editId.value=null;detailId.value=null;}}}finally{if(g===generation)loading.value=false;}}
const canManageAccess=ref(false),temporaryUntil=ref<string|null>(null),showAccess=ref(false);
async function accessStatus(){try{const r=await $fetch<{canManage:boolean;temporaryUntil:string|null}>('/api/lab/reviewed-documents/access-status',{retry:0});canManageAccess.value=r.canManage;temporaryUntil.value=r.temporaryUntil;}catch{canManageAccess.value=false;temporaryUntil.value=null;}}
function refresh(){void load();void accessStatus();}
async function startRegistry(){
  const current=++generation;loading.value=true;
  try{
    const [t]=await $fetch<FilterTemplate[]>('/api/lab/reviewed-documents/templates',{query:{defaults:'1'},retry:0,timeout:4500});
    if(t&&current===generation){
      filters.value=t.filters;choices.value=t.choices;materialLabels.value=t.materials;
      applied.value=registryFilterQuery(t.filters,t.choices,true);
    }
  }catch{if(current===generation)notice.value='Не удалось загрузить шаблон по умолчанию. Открыт реестр без шаблона.';}
  if(current===generation)void load();
}
onMounted(()=>{void startRegistry();void accessStatus();});onBeforeUnmount(()=>{generation++;});
function applyFilters(action='Фильтр применён'){applied.value=registryFilterQuery(filters.value,choices.value,fullView.value);page.value=1;void load().then(()=>{if(!error.value&&!loading.value)notify(action,'Записей '+total.value,'info')});}
function resetFilters(){filters.value=emptyRegistryFilters();choices.value={};materialLabels.value=[];applyFilters('Фильтр сброшен');}
function go(p:number){notify('Страница '+p,'','info');page.value=Math.max(1,Math.min(p,pages.value));void load();}
function sizeChanged(){page.value=1;void load();}
function saved(r:{id:number;sequenceNumber:number;code:string}){showCreate.value=false;repeatId.value=null;notice.value=`Запись сохранена: ${r.sequenceNumber} ${r.code}.`;filters.value=emptyRegistryFilters();choices.value={};materialLabels.value=[];applyFilters('Фильтр сброшен');}
function resizeStart(e:PointerEvent,c:RegistryLayout[number]){
  if(e.button!==0||layoutBusy.value||loading.value||!layoutKey.value||resizing.value)return;
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  resizing.value={key:c.key,start:e.clientX,initial:c.width,width:c.width,pointer:e.pointerId};
}
function resizeMove(e:PointerEvent){
  const d=resizing.value;
  if(d&&d.pointer===e.pointerId)d.width=Math.min(800,Math.max(60,Math.round(d.initial+e.clientX-d.start)));
}
function finishResize(e:PointerEvent){
  const d=resizing.value;
  if(!d||d.pointer!==e.pointerId)return;
  resizeMove(e);resizing.value=null;
  if(d.width!==d.initial)resizeColumn(d.key,d.width);
}
function resizeColumn(key:RegistryColumnKey,width:number){
  if(layoutBusy.value||loading.value||!layoutKey.value)return;
  const next=layout.value.map(c=>c.key===key?{...c,width}:c);
  void persistLayout(normalizeRegistryLayout(next,fullView.value,adminView.value),true);
}
function startRepeat(id:number){detailId.value=null;repeatId.value=id;}
function startEdit(id:number){detailId.value=null;editId.value=id;}
function updated(r:{id:number;sequenceNumber:number;code:string}){editId.value=null;notice.value=`Запись № ${r.id} изменена.`;void load();}
function archived(id:number){detailId.value=null;notice.value=`Запись № ${id} перемещена в архив.`;void load();}
function settings(){layoutError.value='';showSettings.value=true;}
async function persistLayout(next:RegistryLayout,fromHeader:boolean){
  const key=layoutKey.value;
  if(!key||layoutBusy.value)return;
  const previous=layout.value;
  layoutBusy.value=true;
  layoutError.value='';
  if(fromHeader)layout.value=next;
  try{
    await $fetch('/api/lab/reviewed-documents/layout',{method:'POST',headers:{'x-space-rrd':'1'},retry:0});
    if(key!==layoutKey.value)return;
    layout.value=next;
    try{
      localStorage.setItem(key,JSON.stringify(next));
      if(fromHeader)notify('Расположение и ширина столбцов сохранены','','info');
      else notice.value='Настройки столбцов сохранены в этом браузере.';
    }catch{notice.value='Настройки применены, но браузер не разрешает их сохранить.';}
    if(!fromHeader)showSettings.value=false;
  }catch(e){
    if(key!==layoutKey.value)return;
    if(fromHeader){
      layout.value=previous;
      notice.value='Предыдущие настройки столбцов восстановлены. '+message(e);
    }else layoutError.value=message(e);
  }finally{layoutBusy.value=false;}
}
function moveHeaders(next:{key:RegistryColumnKey}[]){
  if(resizing.value || showSettings.value || loading.value || layoutBusy.value)return;
  const order=reorderVisibleRegistryColumns(layout.value,next.map(c=>c.key));
  if(order!==layout.value)void persistLayout(order,true);
}
function saveLayout(next:RegistryLayout){
  if(!next.some(c=>c.visible)){layoutError.value='Выберите хотя бы один столбец.';return;}
  return persistLayout(normalizeRegistryLayout(next,fullView.value,adminView.value),false);
}
watch(fullView,v=>{if(!v){showExport.value=false;showStatistics.value=false;showFilters.value=false;delete filters.value.materialIds;delete applied.value.materialIds;materialLabels.value=[];for(const k of ['materials','manufacturers'] as const){filters.value[k]='';delete choices.value[k];}}});
const formatDate=(date:string)=>date.split('-').reverse().join('.');
const statusLabel=(key:string)=>REVIEWED_DOCUMENT_STATUSES.find(x=>x.key===key)?.label||key;
function value(r:RegistryRow,key:RegistryColumnKey):string{
  switch(key){case 'basis':return r.contractObject?.contract.number||r.guaranteeLetterNumber||'—';case 'object':return r.object.name;case 'incomingDate':return formatDate(r.incomingDate);case 'incomingNumber':return r.incomingNumber;case 'reviewers':return reviewerNames(r);case 'supplier':return supplierName(r);case 'contractor':return r.contractor.name;case 'mixture':return displayRegistryMixture(r.documentType.code,r.mixtureDescription);case 'code':return `${r.sequenceNumber} ${r.documentType.code}`;case 'composition':return r.compositionNumber||'—';case 'status':return statusLabel(r.status);case 'note':return r.note||'—';case 'attachments':return String(r._count?.attachments||0);case 'author':return shortName(r.createdBy?.fullName||r.createdBy?.login);case 'createdAt':return formatRegistryCreatedAt(r.createdAt);default:return '—';}
}

errors(()=>error.value,()=>layoutError.value,()=>exportError.value)
notices(()=>notice.value)
watch(showCreate,open=>{if(open)notify('Создание записи','','info')})
watch(showStatistics,open=>{if(open)notify('Статистика','','info')})
watch(showAccess,open=>{if(open)notify('Настройки доступа','','info')})
watch(showFilters,open=>{if(open)notify('Настройка фильтра','','info')})
watch(showExport,open=>{if(open)notify('Выгрузка в Excel','','info')})
watch(showSettings,open=>{if(open)notify('Настройка полей','','info')})
</script>
<template>
  <section class="rrd-workspace" :aria-label="REVIEWED_DOCUMENTS_TITLE">
    <header class="rrd-header">
      <div class="rrd-heading"><Icon name="streamline-freehand-color:office-stamp-document" size="22" aria-hidden="true"/><h1>{{ REVIEWED_DOCUMENTS_TITLE }}</h1></div>
      <div class="rrd-tools">
        <UButton v-if="fullView" color="primary" @click="showCreate=true"><Icon name="streamline-freehand-color:edit-pen-write-paper" size="22"/>Создать запись</UButton>
        <UButton color="neutral" variant="outline" :disabled="!layoutKey" :aria-expanded="showFilters" title="Параметры фильтра" @click="showFilters=true">
          <Icon name="streamline-freehand-color:filter" size="20"/>Настройка фильтра
          <UBadge v-if="activeFilters" size="sm" color="primary">{{activeFilters}}</UBadge>
        </UButton>
        <UButton color="neutral" variant="outline" :disabled="!layoutKey||layoutBusy" @click="settings">
          <Icon name="streamline-freehand-color:app-window-layout" size="22" aria-hidden="true" class="shrink-0" />
          Настройка полей
        </UButton>
        <UButton v-if="canManageAccess" color="neutral" variant="outline" @click="showAccess=true">
          <Icon name="streamline-freehand-color:security-shield-settings" size="22" aria-hidden="true" class="shrink-0" />
          Настройки доступа
        </UButton>
        <UButton v-if="fullView" color="neutral" variant="outline" @click="showStatistics=true">
          <Icon name="streamline-freehand-color:trading-graph" size="22" aria-hidden="true" class="shrink-0" />
          Статистика
        </UButton>
        <UTooltip v-if="fullView" text="Экспорт записей">
          <UButton color="neutral" variant="outline" aria-label="Excel" :disabled="loading||exporting||!!error" @click="exportError='';showExport=true">
            <Icon name="streamline-freehand-color:database-hand" size="24"/>
            <Icon name="material-symbols:line-end-arrow-notch"/>
            <Icon name="vscode-icons:file-type-excel2" size="24"/>
          </UButton>
        </UTooltip>
      </div>
    </header>
    <div v-if="temporaryUntil" class="rrd-notice"><Icon name="lucide:clock" size="18"/> Временное замещение до {{formatDate(temporaryUntil)}} включительно (МСК). Полномочия проверяются сервером.</div>
    <form class="rrd-search" @submit.prevent="applyFilters('Поиск выполнен')">
      <input v-model="filters.search" aria-label="Поиск по реестру" placeholder="Поиск по реестру… (договор, объект, письмо, код)" maxlength="200"/>
      <UButton type="submit" icon="lucide:search" :disabled="loading">Найти</UButton>
      <UButton type="button" color="neutral" variant="outline" :disabled="loading" @click="resetFilters">Сбросить</UButton>
    </form>
    <ReviewFilters v-if="showFilters" :initial="filters" :choices="choices" :full="fullView" :materials="materialLabels"
      @apply="setFilters" @close="showFilters=false"/>
    <ReviewExport v-if="showExport&&fullView" :count="total" :quick="!!applied.search" :busy="exporting" :error="exportError"
      @close="showExport=false" @export="exportRegistry"/>
    <div v-if="notice && /не удалось|не разрешает|восстановлены/i.test(notice)" class="rrd-notice" role="status"><Icon name="lucide:info" size="18"/><span>{{ notice }}</span><UButton size="xs" variant="ghost" color="neutral" icon="lucide:x" aria-label="Закрыть сообщение" @click="notice=''"/></div>
    <div class="rrd-table-scroll" tabindex="0" aria-label="Записи реестра">
      <table class="rrd-table text-sm" :style="{width:`${columns.reduce((sum,c)=>sum+c.width,0)}px`}">
        <colgroup><col v-for="c in columns" :key="c.key" :style="{width:`${c.width}px`}"/></colgroup>
        <thead>
          <Draggable tag="tr" item-key="key" :model-value="columns" direction="horizontal"
            :disabled="!layoutKey || layoutBusy || loading || !!resizing" filter=".rrd-resize" :prevent-on-filter="false" :animation="120" :scroll-sensitivity="60"
            ghost-class="rrd-column-ghost" drag-class="cursor-grabbing" :delay-on-touch-only="true" :delay="160"
            @update:model-value="moveHeaders">
            <template #item="{ element: c }">
              <th scope="col" :data-column="c.key"
                class="text-xs font-medium text-gray-500 tracking-wider select-none cursor-grab"
                :class="{'rrd-sizing':resizing?.key===c.key}">
                <div class="rrd-head-content"><span :title="c.label">{{ c.label }}</span></div>
                <span class="rrd-resize" role="separator" aria-orientation="vertical" tabindex="0"
                  :aria-label="'Ширина столбца «'+c.label+'»'" :aria-valuenow="c.width" :aria-valuemin="60" :aria-valuemax="800"
                  title="Потяните для изменения ширины. Двойной щелчок вернёт исходную ширину"
                  @mousedown.stop @touchstart.stop @click.stop @pointerdown.stop.prevent="resizeStart($event,c)"
                  @pointermove.stop="resizeMove" @pointerup.stop="finishResize" @pointercancel="resizing=null" @lostpointercapture="resizing=null"
                  @keydown.left.stop.prevent="resizeColumn(c.key,c.width-10)" @keydown.right.stop.prevent="resizeColumn(c.key,c.width+10)"
                  @dblclick.stop="resizeColumn(c.key,registryColumns.find(x=>x.key===c.key)?.width||c.width)"/>
              </th>
            </template>
          </Draggable>
        </thead>
        <tbody>
          <tr v-for="r in rows" :key="r.id" @dblclick="openDetail(r.id)">
            <td v-for="(c,index) in columns" :key="c.key" :data-column="c.key"
              class="text-gray-700 rrd-hint-cell"
              :class="{'rrd-status':c.key==='status','rrd-good':c.key==='status'&&r.status==='RECOMMENDED',
                'rrd-bad':c.key==='status'&&r.status==='NOT_RECOMMENDED','rrd-has-open':!hasCode&&index===0}">
              <button v-if="!hasCode&&index===0" type="button" class="rrd-detail-link rrd-open"
                :aria-label="'Открыть документ '+value(r,'code')" title="Открыть запись"
                @click.stop="openDetail(r.id)" @dblclick.stop>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M10 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5M14 3h7v7M21 3 10 14"/>
                </svg>
              </button>
              <RegistryHint v-if="c.key==='materials'||c.key==='layer'" :kind="c.key" :row="r"/>
              <RegistryText v-else :text="value(r,c.key)"
                :action="c.key==='code' ? 'code' : c.key==='attachments' && fullView ? 'files' : undefined"
                @activate="openDetail(r.id,c.key==='attachments'?'files':'main')"/>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-if="loading||error||!rows.length" class="rrd-empty"><p v-if="loading">Загрузка…</p><p v-else-if="error" role="alert">{{ error }}</p><p v-else>{{ activeFilters?'Нет записей по заданным фильтрам.':'Записей пока нет.' }}</p></div>
    </div>
    <div class="rrd-pagination"><span>Всего: {{ total }}</span><span v-if="total&&!loading">Показано {{ (page-1)*pageSize+1 }}–{{ Math.min(page*pageSize,total) }}</span><label>На странице: <ReviewSelect v-model="pageSize" label="Строк на странице" :items="[10,25,50].map(n=>({value:n,label:String(n)}))" :disabled="loading" @change="sizeChanged"/></label><UButton size="xs" variant="outline" :disabled="loading||page<=1" @click="go(page-1)">Назад</UButton><span>{{ page }} / {{ pages }}</span><UButton size="xs" variant="outline" :disabled="loading||page>=pages" @click="go(page+1)">Вперёд</UButton></div>
    <ReviewStatistics v-if="showStatistics&&fullView" @close="showStatistics=false" @changed="load"/>
    <TemporaryAccess v-if="showAccess" @close="showAccess=false;refresh()"/>
    <CreateReview v-if="showCreate" @close="showCreate=false" @saved="saved"/>
    <CreateReview v-if="repeatId!==null" :key="`repeat-${repeatId}`" :repeat-id="repeatId" @close="repeatId=null" @saved="saved"/>
    <CreateReview v-if="editId!==null" :key="`edit-${editId}`" :edit-id="editId" @close="editId=null" @saved="updated"/>
    <ReviewDetails v-if="detailId!==null" :key="detailId" :id="detailId" :initial-tab="detailTab" @close="detailId=null" @attachments-changed="load" @edit="startEdit" @repeat="startRepeat" @archived="archived"/>
    <ReviewTableSettings v-if="showSettings" :layout="layout" :labels="labels" :saving="layoutBusy" :error="layoutError"
      @close="showSettings=false" @save="saveLayout"/>
  </section>
</template>
<style scoped>
.rrd-workspace{position:absolute;inset:0;display:flex;flex-direction:column;min-width:0;min-height:0;gap:8px;padding:8px;overflow:hidden;color:var(--space-erg-text,var(--ui-text));background:var(--space-erg-panel,var(--ui-bg));border:1px solid var(--space-erg-line,var(--ui-border));border-radius:8px}
.rrd-header{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;flex:none;padding:4px 2px}
.rrd-heading,.rrd-tools,.rrd-notice{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.rrd-heading h1{font-size:16px;line-height:1.4;font-weight:600;margin:0}
.rrd-tools{justify-content:flex-end}
.rrd-notice{flex:none;flex-wrap:nowrap;padding:8px 10px;border:1px solid var(--space-erg-line,var(--ui-border));border-radius:6px;background:var(--space-erg-raised,var(--ui-bg-elevated));font-size:13px;color:var(--space-erg-muted,var(--ui-text-muted))}
.rrd-notice :deep(svg){flex:none}
.rrd-table-scroll{isolation:isolate;flex:1;min-width:0;min-height:0;overflow:auto;position:relative;border:1px solid var(--space-erg-line,var(--ui-border));border-radius:6px;scrollbar-width:thin}
.rrd-table{table-layout:fixed;border-collapse:separate;border-spacing:0}
.rrd-head-content{display:flex;gap:6px;align-items:center;justify-content:space-between}
.rrd-head-content>span{min-width:0;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2;overflow:hidden}
.rrd-resize{position:absolute;right:0;top:0;bottom:0;width:9px;z-index:3;cursor:col-resize;touch-action:none}
.rrd-resize::after{content:'';position:absolute;right:0;inset-block:0;width:1px;background:var(--space-erg-line,var(--ui-border))}
th:hover .rrd-resize::after,.rrd-resize:focus-visible::after,.rrd-sizing .rrd-resize::after{width:4px;background:var(--ui-primary)}
.rrd-table th:active{cursor:grabbing}
.rrd-column-ghost{opacity:.45;box-shadow:inset 0 -3px var(--ui-primary)}
.rrd-table td.rrd-hint-cell,.rrd-table td.rrd-has-open{position:relative}
.rrd-table td.rrd-has-open{padding-left:28px}
.rrd-open{position:absolute;top:3px;left:2px;z-index:1;justify-content:center;width:23px;height:23px;border-radius:4px}.rrd-open:hover{background:var(--ui-bg-accented)}
.rrd-table th{position:sticky;top:0;z-index:2;text-align:left;vertical-align:middle;padding:8px;white-space:normal;overflow-wrap:anywhere;border-bottom:1px solid var(--space-erg-line,var(--ui-border));border-right:1px solid var(--space-erg-line,var(--ui-border));background:var(--space-erg-raised,var(--ui-bg-elevated))}
.rrd-empty{position:sticky;left:0;width:100%;display:flex;flex-direction:column;align-items:center;gap:7px;padding:42px 12px;text-align:center;color:var(--space-erg-muted,var(--ui-text-muted));font-size:13px}
.rrd-empty p{font-weight:600;margin:0;color:var(--space-erg-text,var(--ui-text))}
@media(max-width:900px){.rrd-heading h1{font-size:14px}.rrd-empty{padding-top:24px}}
.rrd-table td{padding:4px 8px;border-bottom:1px solid var(--space-erg-line,var(--ui-border));vertical-align:top;overflow-wrap:anywhere}.rrd-pagination{display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;font-size:12px}.rrd-pagination select{border:1px solid var(--ui-border);border-radius:4px;padding:3px;background:var(--ui-bg)}

.rrd-search{display:flex;gap:6px;flex:none;align-items:center}.rrd-search input{flex:1;min-width:0}.rrd-search input{border:1px solid var(--space-erg-line,var(--ui-border));background:var(--space-erg-panel,var(--ui-bg));color:inherit;border-radius:5px;padding:6px 8px;font-size:12px;min-height:30px}.rrd-table td{white-space:nowrap}.rrd-table tbody tr:hover{background:var(--ui-bg-accented)}.rrd-detail-link{color:var(--ui-primary);max-width:100%;cursor:pointer;display:inline-flex;gap:4px;align-items:center}.rrd-detail-link :deep(.iconify){flex:none}.rrd-detail-link:hover{text-decoration:underline}.rrd-status{font-weight:600}.rrd-good{color:#15803d}.rrd-bad{color:#b91c1c}:global(.dark) .rrd-good{color:#86efac}:global(.dark) .rrd-bad{color:#fca5a5}@media(max-width:700px){.rrd-search{flex-wrap:wrap}}
</style>
