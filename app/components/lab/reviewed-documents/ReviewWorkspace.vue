<script setup lang="ts">
import Draggable from 'vuedraggable';
import RegistryText from './RegistryText.vue';
import RegistryHint from './RegistryHint.vue';
import ObjectCard from './ObjectCard.vue';
import ReviewDialogHead from './ReviewDialogHead.vue';
const showObjects=ref(false);
import CreateReview from './CreateReview.vue';
import ReviewDetails from './ReviewDetails.vue';
import TemporaryAccess from './TemporaryAccess.vue';
import ReviewStatistics from './ReviewStatistics.vue';
import ReviewFilterDate from './ReviewFilterDate.vue';
import ReviewFilterSelect from './ReviewFilterSelect.vue';
import {downloadReviewWorkbook} from '~~/app/utils/rrd-download';
import { REVIEWED_DOCUMENTS_TITLE, REVIEWED_DOCUMENT_STATUSES } from '~~/shared/lab-reviewed-documents/catalog';
import {displayRegistryMixture,formatRegistryCreatedAt,registryTableColumns,reorderVisibleRegistryColumns,registryColumns,registryChoiceFields,registryFilterQuery,normalizeRegistryLayout,reorderRegistryLayout,emptyRegistryFilters,type RegistryColumnKey,type RegistryLayout,type RegistryRow,type RegistryFilters,type RegistryChoices,type RegistryFilterQuery} from '~~/shared/lab-reviewed-documents/registry';
const rows=ref<RegistryRow[]>([]),total=ref(0),page=ref(1),pageSize=ref(25),loading=ref(false),fullView=ref(false),adminView=ref(false),showCreate=ref(false),repeatId=ref<number|null>(null),editId=ref<number|null>(null),detailId=ref<number|null>(null),error=ref(''),notice=ref('');let generation=0;
const detailTab=ref<'main'|'files'>('main');
const showStatistics=ref(false),exporting=ref(false);
async function exportRegistry(){if(!fullView.value||loading.value||exporting.value)return;exporting.value=true;notice.value='';try{await downloadReviewWorkbook({kind:'registry',...applied.value,sort:sort.value,dir:dir.value},'Space-RRD-registry.xlsx');notice.value='Excel сформирован по применённым фильтрам.';}catch(e){notice.value=message(e);}finally{exporting.value=false;}}
function openDetail(id:number,tab:'main'|'files'='main'){detailTab.value=tab;detailId.value=id;}
const filters=ref<RegistryFilters>(emptyRegistryFilters()),choices=ref<RegistryChoices>({}),applied=ref<RegistryFilterQuery>(emptyRegistryFilters()),showFilters=ref(false),sort=ref<RegistryColumnKey>('createdAt'),dir=ref<'asc'|'desc'>('desc');
const layout=ref<RegistryLayout>(normalizeRegistryLayout(null,false)),draft=ref<RegistryLayout>([]),showSettings=ref(false),layoutBusy=ref(false),layoutError=ref('');const layoutKey=ref('');
const pages=computed(()=>Math.max(1,Math.ceil(total.value/pageSize.value)));
const activeFilters=computed(()=>Object.values(applied.value).filter(Boolean).length);
const filterLabels=Object.fromEntries(registryColumns.map(c=>[c.key,c.label])) as Record<RegistryColumnKey,string>;
const filterFields=computed(()=>registryChoiceFields.filter(k=>fullView.value||!['materials','manufacturers'].includes(k)));
const labels={...filterLabels,materials:'Материалы и производители'};
const columns=computed(()=>{
  const visible=new Map(registryTableColumns(fullView.value,adminView.value).map(c=>[c.key as RegistryColumnKey,c]));
  return layout.value.filter(c=>c.visible&&visible.has(c.key))
    .map(c=>({...c,label:labels[c.key],sortable:visible.get(c.key)!.sortable}));
});
const hasCode=computed(()=>columns.value.some(c=>c.key==='code'));
const message=(e:any)=>e?.data?.data?.message||e?.data?.message||e?.message||'Операция не выполнена.';
function restoreLayout(actorId:number,full:boolean,admin:boolean){const key=`space.rrd.registry.v1.${actorId}.${admin?'admin':full?'full':'partial'}`;if(key===layoutKey.value)return;layoutKey.value=key;let stored:unknown;try{stored=JSON.parse(localStorage.getItem(key)||(admin?localStorage.getItem(`space.rrd.registry.v1.${actorId}.full`):null)||'null');}catch{}layout.value=normalizeRegistryLayout(stored,full,admin);showSettings.value=false;}
async function load(){const g=++generation;loading.value=true;error.value='';rows.value=[];try{
  const result=await $fetch<{rows:RegistryRow[];total:number;fullView:boolean;adminView:boolean;actorId:number}>('/api/lab/reviewed-documents/records',{query:{page:page.value,pageSize:pageSize.value,...applied.value,sort:sort.value,dir:dir.value},retry:0});
  if(g!==generation)return;fullView.value=result.fullView;adminView.value=result.adminView;restoreLayout(result.actorId,result.fullView,result.adminView);total.value=result.total;
  if(page.value>pages.value){page.value=pages.value;void load();return;}rows.value=result.rows;
}catch(e:any){if(g===generation){rows.value=[];total.value=0;error.value=message(e);if([401,403].includes(e?.statusCode||e?.status||e?.response?.status)){fullView.value=false;adminView.value=false;for(const k of ['materials','manufacturers'] as const){filters.value[k]='';applied.value[k]='';delete choices.value[k];delete applied.value[`${k}Choice`];}layout.value=normalizeRegistryLayout(layout.value,false);layoutKey.value='';showSettings.value=false;showCreate.value=false;repeatId.value=null;editId.value=null;detailId.value=null;}}}finally{if(g===generation)loading.value=false;}}
const canManageAccess=ref(false),temporaryUntil=ref<string|null>(null),showAccess=ref(false);
async function accessStatus(){try{const r=await $fetch<{canManage:boolean;temporaryUntil:string|null}>('/api/lab/reviewed-documents/access-status',{retry:0});canManageAccess.value=r.canManage;temporaryUntil.value=r.temporaryUntil;}catch{canManageAccess.value=false;temporaryUntil.value=null;}}
function refresh(){void load();void accessStatus();}
onMounted(()=>{void load();void accessStatus();});onBeforeUnmount(()=>{generation++;});
function applyFilters(){applied.value=registryFilterQuery(filters.value,choices.value,fullView.value);page.value=1;void load();}
function resetFilters(){filters.value=emptyRegistryFilters();choices.value={};sort.value='createdAt';dir.value='desc';applyFilters();}
function changeSort(key:RegistryColumnKey){if(!registryColumns.find(x=>x.key===key)?.sortable)return;dir.value=sort.value===key&&dir.value==='asc'?'desc':'asc';sort.value=key;page.value=1;void load();}
function go(p:number){page.value=Math.max(1,Math.min(p,pages.value));void load();}
function sizeChanged(){page.value=1;void load();}
function saved(r:{id:number;sequenceNumber:number;code:string}){showCreate.value=false;repeatId.value=null;notice.value=`Запись сохранена: ${r.sequenceNumber} ${r.code}.`;filters.value=emptyRegistryFilters();choices.value={};sort.value='createdAt';dir.value='desc';applyFilters();}
const dragging=ref<RegistryColumnKey|null>(null),dropTarget=ref<RegistryColumnKey|null>(null),dropAfter=ref(false);
function clearDrag(){dragging.value=null;dropTarget.value=null;dropAfter.value=false;}
function dragStart(e:DragEvent,key:RegistryColumnKey){if(layoutBusy.value||!e.dataTransfer){e.preventDefault();return;}dragging.value=key;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',key);const row=(e.currentTarget as HTMLElement).closest('.rrd-setting-row');if(row)e.dataTransfer.setDragImage(row,20,16);}
function dragOver(e:DragEvent,key:RegistryColumnKey){if(!dragging.value||layoutBusy.value||dragging.value===key){dropTarget.value=null;return;}e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='move';const bounds=(e.currentTarget as HTMLElement).getBoundingClientRect();dropTarget.value=key;dropAfter.value=e.clientY>=bounds.top+bounds.height/2;}
function dropColumn(e:DragEvent,key:RegistryColumnKey){if(dragging.value&&!layoutBusy.value&&dropTarget.value===key){e.preventDefault();draft.value=reorderRegistryLayout(draft.value,dragging.value,key,dropAfter.value);}clearDrag();}
function startRepeat(id:number){detailId.value=null;repeatId.value=id;}
function startEdit(id:number){detailId.value=null;editId.value=id;}
function updated(r:{id:number;sequenceNumber:number;code:string}){editId.value=null;notice.value=`Запись № ${r.id} изменена.`;void load();}
function archived(id:number){detailId.value=null;notice.value=`Запись № ${id} перемещена в архив.`;void load();}
function settings(){clearDrag();draft.value=layout.value.map(c=>({...c}));layoutError.value='';showSettings.value=true;}
function move(i:number,delta:number){clearDrag();const j=i+delta;if(j<0||j>=draft.value.length)return;const a=[...draft.value];[a[i],a[j]]=[a[j]!,a[i]!];draft.value=a;}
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
      if(!fromHeader)notice.value='Настройки столбцов сохранены в этом браузере.';
    }catch{notice.value='Настройки применены, но браузер не разрешает их сохранить.';}
    if(!fromHeader)showSettings.value=false;
  }catch(e){
    if(key!==layoutKey.value)return;
    if(fromHeader){
      layout.value=previous;
      notice.value='Порядок столбцов восстановлен. '+message(e);
    }else layoutError.value=message(e);
  }finally{layoutBusy.value=false;}
}
function moveHeaders(next:{key:RegistryColumnKey}[]){
  if(showSettings.value || loading.value || layoutBusy.value)return;
  const order=reorderVisibleRegistryColumns(layout.value,next.map(c=>c.key));
  if(order!==layout.value)void persistLayout(order,true);
}
function saveLayout(){
  if(!draft.value.some(c=>c.visible)){layoutError.value='Выберите хотя бы один столбец.';return;}
  return persistLayout(normalizeRegistryLayout(draft.value,fullView.value,adminView.value),false);
}
watch(fullView,v=>{if(!v){for(const k of ['materials','manufacturers'] as const){filters.value[k]='';delete choices.value[k];}}});
const formatDate=(date:string)=>date.split('-').reverse().join('.');
const statusLabel=(key:string)=>REVIEWED_DOCUMENT_STATUSES.find(x=>x.key===key)?.label||key;
function value(r:RegistryRow,key:RegistryColumnKey):string{
  switch(key){case 'basis':return r.contractObject?.contract.number||r.guaranteeLetterNumber||'—';case 'object':return r.object.name;case 'incomingDate':return formatDate(r.incomingDate);case 'incomingNumber':return r.incomingNumber;case 'reviewers':return r.pendingReviewer?.name||r.reviewers.map(x=>x.user.fullName||x.user.login||'—').join(', ');case 'supplier':return r.supplier?.name||'—';case 'contractor':return r.contractor.name;case 'mixture':return displayRegistryMixture(r.documentType.code,r.mixtureDescription);case 'code':return `${r.sequenceNumber} ${r.documentType.code}`;case 'composition':return r.compositionNumber||'—';case 'status':return statusLabel(r.status);case 'note':return r.note||'—';case 'attachments':return String(r._count?.attachments||0);case 'author':return r.createdBy?.fullName||r.createdBy?.login||'—';case 'createdAt':return formatRegistryCreatedAt(r.createdAt);default:return '—';}
}
</script>
<template>
  <section class="rrd-workspace" :aria-label="REVIEWED_DOCUMENTS_TITLE">
    <header class="rrd-header">
      <div class="rrd-heading"><Icon name="streamline-freehand-color:office-stamp-document" size="22" aria-hidden="true"/><h1>{{ REVIEWED_DOCUMENTS_TITLE }}</h1></div>
      <div class="rrd-tools">
        <UButton v-if="fullView" icon="lucide:plus" color="primary" @click="showCreate=true">Создать запись</UButton>
        <UButton v-if="fullView" color="neutral" variant="outline" @click="showObjects=true">
          <Icon name="streamline-freehand-color:office-business-card" size="22" aria-hidden="true" class="shrink-0" />
          Карточки объектов
        </UButton>
        <UButton color="neutral" variant="outline" :disabled="loading" @click="refresh">
          <Icon name="streamline-freehand-color:data-transfer-sync" size="22" aria-hidden="true" class="shrink-0" />
          Обновить
        </UButton>
        <UButton icon="lucide:filter" :color="showFilters||activeFilters?'primary':'neutral'" variant="outline" :aria-expanded="showFilters" @click="showFilters=!showFilters">Фильтры{{ activeFilters?` (${activeFilters})`:'' }}</UButton>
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
        <UButton v-if="fullView" icon="lucide:download" color="neutral" variant="outline" :loading="exporting" :disabled="loading||exporting||!!error" title="Выгрузить все записи по применённым фильтрам и сортировке" @click="exportRegistry">Excel</UButton>
      </div>
    </header>
    <div v-if="temporaryUntil" class="rrd-notice"><Icon name="lucide:clock" size="18"/> Временное замещение до {{formatDate(temporaryUntil)}} включительно (МСК). Полномочия проверяются сервером.</div>
    <form class="rrd-search" @submit.prevent="applyFilters">
      <input v-model="filters.search" aria-label="Поиск по реестру" placeholder="Поиск по реестру… (договор, объект, письмо, код)" maxlength="200"/>
      <UButton type="submit" icon="lucide:search" :disabled="loading">Найти</UButton>
      <UButton type="button" color="neutral" variant="outline" :disabled="loading" @click="resetFilters">Сбросить</UButton>
    </form>
    <div v-if="showFilters" class="rrd-filter-panel">
      <div class="rrd-filter-grid">
        <label>Статус<select v-model="filters.status"><option value="">Все статусы</option><option v-for="s in REVIEWED_DOCUMENT_STATUSES" :key="s.key" :value="s.key">{{ s.label }}</option></select></label>
        <ReviewFilterDate v-model="filters.dateFrom" label="Дата входящего письма с" @apply="applyFilters"/>
        <ReviewFilterDate v-model="filters.dateTo" label="Дата входящего письма по" @apply="applyFilters"/>
        <ReviewFilterSelect v-for="k in filterFields" :key="k" v-model="filters[k]" v-model:choice="choices[k]" :field="k" :label="filterLabels[k]" @apply="applyFilters"/>
        <label>Примечание<input v-model="filters.note" maxlength="200" placeholder="Содержит…" @keydown.enter.prevent="applyFilters"/></label>
      </div>
      <div class="rrd-tools mt-2"><UButton size="sm" :disabled="loading" @click="applyFilters();showFilters=false">Применить</UButton><UButton size="sm" color="neutral" variant="outline" @click="showFilters=false">Свернуть</UButton></div>
    </div>
    <div v-if="notice" class="rrd-notice" role="status"><Icon name="lucide:info" size="18"/><span>{{ notice }}</span><UButton size="xs" variant="ghost" color="neutral" icon="lucide:x" aria-label="Закрыть сообщение" @click="notice=''"/></div>
    <div class="rrd-table-scroll" tabindex="0" aria-label="Записи реестра">
      <table class="rrd-table text-sm" :style="{width:`${columns.reduce((sum,c)=>sum+c.width,0)}px`}">
        <colgroup><col v-for="c in columns" :key="c.key" :style="{width:`${c.width}px`}"/></colgroup>
        <thead>
          <Draggable tag="tr" item-key="key" :model-value="columns" direction="horizontal"
            :disabled="!layoutKey || layoutBusy || loading" :animation="120" :scroll-sensitivity="60"
            ghost-class="rrd-column-ghost" drag-class="cursor-grabbing" :delay-on-touch-only="true" :delay="160"
            @update:model-value="moveHeaders">
            <template #item="{ element: c }">
              <th scope="col" :data-column="c.key"
                class="text-xs font-medium text-gray-500 uppercase tracking-wider select-none cursor-grab"
                :aria-sort="c.sortable?(sort===c.key?(dir==='asc'?'ascending':'descending'):'none'):undefined">
                <div class="rrd-head-content">
                  <span :title="c.label">{{ c.label }}</span>
                  <button v-if="c.sortable" type="button" class="rrd-sort" :disabled="loading"
                    :aria-label="'Сортировать по полю «'+c.label+'»'" title="Сортировать"
                    @mousedown.stop @touchstart.stop @click.stop="changeSort(c.key)">
                    {{ sort===c.key ? (dir==='asc'?'↑':'↓') : '↕' }}
                  </button>
                </div>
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
    <div class="rrd-pagination"><span>Всего: {{ total }}</span><span v-if="total&&!loading">Показано {{ (page-1)*pageSize+1 }}–{{ Math.min(page*pageSize,total) }}</span><label>На странице: <select v-model.number="pageSize" :disabled="loading" @change="sizeChanged"><option v-for="n in [10,25,50]" :key="n" :value="n">{{ n }}</option></select></label><UButton size="xs" variant="outline" :disabled="loading||page<=1" @click="go(page-1)">Назад</UButton><span>{{ page }} / {{ pages }}</span><UButton size="xs" variant="outline" :disabled="loading||page>=pages" @click="go(page+1)">Вперёд</UButton></div>
    <ReviewStatistics v-if="showStatistics&&fullView" @close="showStatistics=false"/>
    <TemporaryAccess v-if="showAccess" @close="showAccess=false;refresh()"/>
    <UModal v-if="fullView&&showObjects" v-model:open="showObjects" title="Карточки объектов РРД" :close="false"
      :ui="{content:'space-lab-dialog w-[96vw] sm:max-w-[1280px] h-[88dvh] max-h-[94dvh] flex flex-col',body:'flex flex-col w-full min-w-0 min-h-0 flex-1 overflow-auto p-0 sm:p-0',header:'shrink-0',footer:'shrink-0'}">
      <template #header><ReviewDialogHead title="Карточки объектов РРД" icon="lucide:building-2" @close="showObjects=false"/></template>
      <template #body><ObjectCard dialog @changed="load"/></template>
      <template #footer><div class="flex justify-end w-full"><UButton color="neutral" variant="outline" @click="showObjects=false">Закрыть</UButton></div></template>
    </UModal>
    <CreateReview v-if="showCreate" @close="showCreate=false" @saved="saved"/>
    <CreateReview v-if="repeatId!==null" :key="`repeat-${repeatId}`" :repeat-id="repeatId" @close="repeatId=null" @saved="saved"/>
    <CreateReview v-if="editId!==null" :key="`edit-${editId}`" :edit-id="editId" @close="editId=null" @saved="updated"/>
    <ReviewDetails v-if="detailId!==null" :key="detailId" :id="detailId" :initial-tab="detailTab" @close="detailId=null" @attachments-changed="load" @edit="startEdit" @repeat="startRepeat" @archived="archived"/>
    <UModal v-if="showSettings" :open="true" :dismissible="false" :close="false" title="Настройка полей РРД" :ui="{content:'space-lab-dialog sm:max-w-[760px] max-h-[85dvh] flex flex-col',body:'min-h-0 overflow-auto p-0 sm:p-0'}">
      <template #body><div class="rrd-settings-body"><p class="text-sm">Перетащите столбцы за название или значок слева. Можно также использовать стрелки. Укажите видимость и ширину в пикселях. Карточка открывается по коду документа или двойным щелчком по строке.</p><div v-for="(c,i) in draft" :key="c.key" class="rrd-setting-row" :class="{'rrd-dragging':dragging===c.key,'rrd-drop-before':dropTarget===c.key&&!dropAfter,'rrd-drop-after':dropTarget===c.key&&dropAfter}" @dragover="dragOver($event,c.key)" @drop="dropColumn($event,c.key)"><div class="rrd-setting-name"><input v-model="c.visible" type="checkbox" :disabled="layoutBusy" :aria-label="`Показывать: ${labels[c.key]}`"/><span class="rrd-drag-handle" :draggable="!layoutBusy" :title="`Перетащить: ${labels[c.key]}`" @dragstart="dragStart($event,c.key)" @dragend="clearDrag"><Icon name="lucide:grip-vertical" size="16" aria-hidden="true"/> <span>{{ labels[c.key] }}</span></span></div><input v-model.number="c.width" :disabled="layoutBusy" type="number" min="60" max="800" step="10" :aria-label="`Ширина: ${labels[c.key]}`"/><UButton size="xs" icon="lucide:arrow-up" color="neutral" variant="outline" :disabled="i===0||layoutBusy" :aria-label="`Переместить вверх: ${labels[c.key]}`" @click="move(i,-1)"/><UButton size="xs" icon="lucide:arrow-down" color="neutral" variant="outline" :disabled="i===draft.length-1||layoutBusy" :aria-label="`Переместить вниз: ${labels[c.key]}`" @click="move(i,1)"/></div><p v-if="layoutError" class="text-red-600 dark:text-red-400" role="alert">{{ layoutError }}</p></div></template>
      <template #footer><div class="rrd-tools w-full"><UButton color="neutral" variant="outline" :disabled="layoutBusy" @click="draft=normalizeRegistryLayout(null,fullView,adminView)">По умолчанию</UButton><UButton color="neutral" variant="outline" :disabled="layoutBusy" @click="showSettings=false">Отмена</UButton><UButton :loading="layoutBusy" :disabled="layoutBusy" @click="saveLayout">Применить</UButton></div></template>
    </UModal>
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
.rrd-table{table-layout:fixed;min-width:100%;border-collapse:separate;border-spacing:0}
.rrd-head-content{display:flex;gap:6px;align-items:center;justify-content:space-between}
.rrd-head-content>span{min-width:0;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2;overflow:hidden}
.rrd-sort{display:inline-flex;align-items:center;justify-content:center;flex:none;cursor:pointer;border-radius:4px;width:19px;font-size:1rem;line-height:1.25rem}
.rrd-sort:hover,.rrd-sort:focus-visible{background:var(--ui-bg-accented)}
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

.rrd-search{display:flex;gap:6px;flex:none;align-items:center}.rrd-search input{flex:1;min-width:0}.rrd-search input,.rrd-filter-grid input,.rrd-filter-grid select,.rrd-setting-row input[type=number]{border:1px solid var(--space-erg-line,var(--ui-border));background:var(--space-erg-panel,var(--ui-bg));color:inherit;border-radius:5px;padding:6px 8px;font-size:12px;min-height:30px}.rrd-filter-panel{flex:none;max-height:40%;overflow:auto;padding:10px;border:1px solid var(--space-erg-line,var(--ui-border));border-radius:6px;background:var(--space-erg-raised,var(--ui-bg-elevated))}.rrd-filter-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px}.rrd-filter-grid label{display:flex;flex-direction:column;gap:3px;font-size:12px;min-width:0}.rrd-table td{white-space:nowrap}.rrd-table tbody tr:hover{background:var(--ui-bg-accented)}.rrd-detail-link{color:var(--ui-primary);max-width:100%;cursor:pointer;display:inline-flex;gap:4px;align-items:center}.rrd-detail-link :deep(.iconify){flex:none}.rrd-detail-link:hover{text-decoration:underline}.rrd-status{font-weight:600}.rrd-good{color:#15803d}.rrd-bad{color:#b91c1c}:global(.dark) .rrd-good{color:#86efac}:global(.dark) .rrd-bad{color:#fca5a5}.rrd-settings-body{padding:16px 20px;display:flex;flex-direction:column;gap:5px}.rrd-setting-row{display:grid;grid-template-columns:minmax(0,1fr) 84px 32px 32px;align-items:center;gap:5px;font-size:13px;border-bottom:1px solid var(--ui-border);padding:4px 0}.rrd-setting-row input[type=number]{width:100%;min-width:0}.rrd-setting-row label{min-width:0;overflow-wrap:anywhere}@media(max-width:700px){.rrd-settings-body{padding:12px}.rrd-search{flex-wrap:wrap}.rrd-filter-panel{max-height:45%}}
.rrd-setting-name{display:flex;align-items:center;gap:6px;min-width:0}.rrd-setting-name>input{flex:none}.rrd-drag-handle{display:flex;align-items:center;gap:5px;min-width:0;flex:1;cursor:grab;user-select:none;overflow-wrap:anywhere}.rrd-drag-handle:active{cursor:grabbing}.rrd-drag-handle :deep(svg){flex:none;color:var(--ui-text-muted)}.rrd-setting-row{position:relative}.rrd-dragging{opacity:.45}.rrd-drop-before{box-shadow:inset 0 3px 0 var(--ui-primary)}.rrd-drop-after{box-shadow:inset 0 -3px 0 var(--ui-primary)}
</style>
