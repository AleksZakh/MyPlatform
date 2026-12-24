<script setup lang="ts">
import {useReviewFeedback} from './reviewFeedback'
const {notify,errors}=useReviewFeedback()
import { shortName, reviewerNames, supplierName } from '~~/shared/lab-reviewed-documents/registry';

import ReviewAttachments from './ReviewAttachments.vue';
import {displayRegistryMixture,formatRegistryCreatedAt,type RegistryRow} from '~~/shared/lab-reviewed-documents/registry';
import {REVIEWED_DOCUMENT_STATUSES} from '~~/shared/lab-reviewed-documents/catalog';
const props=defineProps<{id:number;initialTab?:'main'|'files'}>();const emit=defineEmits<{close:[];edit:[number];repeat:[number];archived:[number];attachmentsChanged:[]}>();
const row=ref<RegistryRow|null>(null),fullView=ref(false),loading=ref(true),error=ref('');let generation=0;
const canEdit=ref(false),canArchive=ref(false),archiving=ref(false),archiveError=ref('');
async function archive(){if(!row.value?.version||!canArchive.value||archiving.value||!window.confirm(`Архивировать запись РРД № ${props.id}? Она исчезнет из рабочего реестра, данные сохранятся.`))return;archiving.value=true;archiveError.value='';try{await $fetch(`/api/lab/reviewed-documents/records/${props.id}/archive`,{method:'POST',headers:{'x-space-rrd':'1'},body:{version:row.value.version},retry:0});emit('archived',props.id);}catch(e:any){archiveError.value=e?.data?.data?.message||e?.data?.message||e?.message||'Не удалось архивировать документ.';}finally{archiving.value=false;}}
const tab=ref<'main'|'files'>(props.initialTab||'main');
async function load(){const g=++generation;row.value=null;canEdit.value=false;canArchive.value=false;archiveError.value='';loading.value=true;error.value='';try{const result=await $fetch<{row:RegistryRow;fullView:boolean;canEdit:boolean;canArchive:boolean}>(`/api/lab/reviewed-documents/records/${props.id}`,{retry:0});if(g!==generation)return;row.value=result.row;fullView.value=result.fullView;canEdit.value=result.canEdit;canArchive.value=result.canArchive;if(!result.fullView)tab.value='main';}catch(e:any){if(g===generation)error.value=e?.data?.data?.message||e?.data?.message||e?.message||'Не удалось открыть документ.';}finally{if(g===generation)loading.value=false;}}
async function refreshVersion(){emit('attachmentsChanged');try{const result=await $fetch<{row:RegistryRow;fullView:boolean;canEdit:boolean;canArchive:boolean}>(`/api/lab/reviewed-documents/records/${props.id}`,{retry:0});if(!result.fullView){fullView.value=false;tab.value='main';}row.value=result.row;canEdit.value=result.canEdit;canArchive.value=result.canArchive;}catch{canArchive.value=false;canEdit.value=false;}}
onMounted(load);onBeforeUnmount(()=>{generation++;});
const status=computed(()=>REVIEWED_DOCUMENT_STATUSES.find(s=>s.key===row.value?.status)?.label||'—');
const fields=computed(()=>{
  const r=row.value;
  if(!r)return [];
  return [
    ['№ Договора / гарантийного письма',r.contractObject?.contract.number||(r.guaranteeLetterNumber?`Гарантийное письмо № ${r.guaranteeLetterNumber}`:'—')],
    ['Исполнитель',reviewerNames(r)||'—'],
    ['Дата Входящего письма / задачи ОТД',r.incomingDate.split('-').reverse().join('.')],
    ['№ Входящего письма / задачи ОТД',r.incomingNumber],
    ['Подрядчик',r.contractor.name],
    ['Поставщик смеси',supplierName(r)],
    ['Слой / конструктив',r.constructionLayer?.name||r.constructionLayerText||'—'],
    ['Смесь / карта',displayRegistryMixture(r.documentType.code,r.mixtureDescription)],
    ['Код документа / сверка',`${r.sequenceNumber} ${r.documentType.code}`],
    ['№ Состава',r.compositionNumber||'—'],
    ...(r.createdBy&&r.createdAt?[
      ['Автор записи',shortName(r.createdBy.fullName||r.createdBy.login)],
      ['Дата создания записи (МСК)',formatRegistryCreatedAt(r.createdAt)]
    ]:[]),
    ['Предыдущее рассмотрение',r.previousDocumentId?`Запись № ${r.previousDocumentId}`:'—'],
  ];
});

errors(()=>error.value,()=>archiveError.value)
watch(tab,t=>notify(t==='files'?'Документы':'Основные сведения','','info'))
watch(loading,v=>{if(!v&&row.value)notify('Открыта запись № '+props.id,'','info')})
</script>
<template>
  <UModal :open="true" :dismissible="false" :close="false" :ui="{content:'space-lab-dialog w-[96vw] sm:max-w-[1280px] h-[88dvh] max-h-[94dvh] flex flex-col',body:'flex flex-col w-full min-w-0 min-h-0 flex-1 overflow-hidden p-0 sm:p-0',header:'shrink-0',footer:'shrink-0'}" :title="`Просмотр записи РРД № ${id}`">
    <template #header><div class="rrd-detail-header"><Icon name="streamline-freehand-color:office-stamp-document" size="25"/><h2>Просмотр записи РРД № {{ id }}</h2><UButton color="neutral" variant="ghost" icon="lucide:x" aria-label="Закрыть" :disabled="archiving" @click="emit('close')"/></div></template>
    <template #body><div class="rrd-detail-body">
      <p v-if="loading" role="status">Загрузка…</p><div v-else-if="error"><p class="text-red-600 dark:text-red-400" role="alert">{{ error }}</p><UButton @click="load">Повторить</UButton></div>
      <template v-else-if="row">
        <div class="rrd-detail-tabs"><UButton :color="tab==='main'?'primary':'neutral'" :variant="tab==='main'?'solid':'outline'" @click="tab='main'">Основные сведения</UButton><UButton v-if="fullView" :color="tab==='files'?'primary':'neutral'" :variant="tab==='files'?'solid':'outline'" @click="tab='files'">Документы</UButton></div>
        <div v-if="tab==='main'" class="rrd-summary" :class="{'rrd-with-materials':fullView}">
         <div class="rrd-detail-grid">
          <div class="rrd-detail-field rrd-wide"><span>Наименование объекта</span><div>{{ row.object.name }}</div></div>
          <div v-for="f in fields" :key="f[0]" class="rrd-detail-field">
            <span>{{ f[0] }}</span><div>{{ f[1] }}</div>
          </div>
          <div class="rrd-detail-field">
            <span>Результат рассмотрения</span>
            <strong :class="row.status==='RECOMMENDED'?'text-green-700 dark:text-green-400':'text-red-700 dark:text-red-400'">{{ status }}</strong>
          </div>
          <div class="rrd-detail-field rrd-wide"><span>Примечание</span><div>{{ row.note||'—' }}</div></div>
        </div>
         <aside v-if="fullView" class="rrd-components" aria-label="Материалы и производители">
          <h3><Icon name="lucide:layers" size="17"/>Материалы и производители</h3>
          <table v-if="row.materials?.length" class="rrd-detail-table">
            <thead><tr><th>№</th><th>Материал</th><th>Производитель</th></tr></thead>
            <tbody><tr v-for="m in row.materials" :key="m.position">
              <td>{{m.position}}</td><td>{{m.material?.name||'—'}}</td><td>{{m.manufacturer?.name||'—'}}</td>
            </tr></tbody>
          </table>
          <p v-else class="text-sm text-muted">Материалы не указаны.</p>
         </aside>
        </div>
        <ReviewAttachments v-else-if="tab==='files'&&fullView" :id="id" :can-edit="canEdit" @changed="refreshVersion"/>
      </template>
    </div></template>
    <template #footer><div class="w-full flex flex-col gap-2"><p v-if="archiveError" role="alert" class="text-red-600 dark:text-red-400">{{ archiveError }}</p><div class="flex flex-wrap justify-end gap-2"><UButton v-if="row&&canArchive" color="error" variant="outline" icon="lucide:archive" :loading="archiving" :disabled="archiving" @click="archive">В архив</UButton><UButton v-if="row&&fullView" color="neutral" variant="outline" icon="lucide:copy-plus" :disabled="archiving" @click="emit('repeat',id)">Повторное рассмотрение</UButton><UButton v-if="row&&canEdit" icon="lucide:pencil" :disabled="archiving" @click="emit('edit',id)">Редактировать</UButton><UButton color="neutral" variant="outline" :disabled="archiving" @click="emit('close')">Закрыть</UButton></div></div></template>
  </UModal>
</template>
<style scoped>
.rrd-detail-header{display:flex;align-items:center;gap:8px;width:100%}.rrd-detail-header h2{flex:1;font-size:16px;font-weight:600}
.rrd-detail-body{
  box-sizing:border-box;width:100%;max-width:100%;min-width:0;min-height:0;
  flex:1 1 auto;align-self:stretch;overflow:auto;overscroll-behavior:contain;
  padding:16px 20px;display:flex;flex-direction:column;align-items:stretch;gap:14px
}
.rrd-detail-body>*{min-width:0;width:100%;flex:none}
.rrd-detail-tabs{display:flex;flex-wrap:wrap;gap:6px}
.rrd-detail-grid{display:grid;width:100%;min-width:0;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 18px}
.rrd-detail-field{display:flex;flex-direction:column;gap:4px;min-width:0;width:100%}.rrd-detail-field span{font-size:12px;color:var(--space-erg-muted,var(--ui-text-muted))}.rrd-detail-field div,.rrd-detail-field strong{box-sizing:border-box;width:100%;min-width:0;flex:1 0 auto;font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere;border:1px solid var(--space-erg-line,var(--ui-border));border-radius:5px;padding:7px 9px;background:var(--space-erg-raised,var(--ui-bg-elevated))}.rrd-wide{grid-column:1/-1}.rrd-detail-table{width:100%;font-size:13px;border-collapse:collapse;table-layout:fixed}.rrd-detail-table th,.rrd-detail-table td{padding:7px 9px;border:1px solid var(--space-erg-line,var(--ui-border));text-align:left;overflow-wrap:anywhere}.rrd-detail-table th{background:var(--space-erg-raised,var(--ui-bg-elevated))}.rrd-detail-table th:first-child{width:48px}@media(max-width:700px){.rrd-detail-body{padding:12px}.rrd-detail-grid{grid-template-columns:1fr}}

.rrd-summary{display:grid;grid-template-columns:minmax(0,1fr);align-items:start;gap:16px}
.rrd-with-materials{grid-template-columns:minmax(0,1.15fr) minmax(0,1fr)}
.rrd-detail-grid,.rrd-components{
  box-sizing:border-box;min-width:0;border:1px solid var(--space-erg-line,var(--ui-border));border-radius:10px;
  padding:14px;background:color-mix(in srgb,var(--ui-bg) 92%,var(--ui-text))
}
.rrd-components{background:color-mix(in srgb,var(--ui-bg) 91%,var(--ui-primary));overflow:auto;max-height:calc(88dvh - 214px)}
.rrd-components h3{font-size:14px;font-weight:650;display:flex;align-items:center;gap:7px;margin-bottom:12px}
.rrd-components .rrd-detail-table{width:100%;table-layout:fixed;font-size:13px;border-collapse:separate;border-spacing:0}
.rrd-components .rrd-detail-table :is(th,td){white-space:normal;overflow-wrap:anywhere;vertical-align:top;padding:9px 7px}
.rrd-components th{position:sticky;top:-14px;background:var(--ui-bg-elevated);text-align:left}
.rrd-components td{background:var(--ui-bg)}
.rrd-components :is(td,th):first-child{width:40px;text-align:center}
@media(max-width:880px){.rrd-with-materials{grid-template-columns:minmax(0,1fr)}.rrd-components{max-height:50dvh}}
@media(max-width:580px){.rrd-summary .rrd-detail-grid{grid-template-columns:minmax(0,1fr)}}
</style>
