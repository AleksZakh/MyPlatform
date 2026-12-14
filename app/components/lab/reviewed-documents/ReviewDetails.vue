<script setup lang="ts">
import type {RegistryRow} from '~~/shared/lab-reviewed-documents/registry';
import {REVIEWED_DOCUMENT_STATUSES} from '~~/shared/lab-reviewed-documents/catalog';
const props=defineProps<{id:number}>();const emit=defineEmits<{close:[]}>();
const row=ref<RegistryRow|null>(null),fullView=ref(false),loading=ref(true),error=ref('');let generation=0;
const tab=ref<'main'|'materials'|'files'>('main');
async function load(){const g=++generation;row.value=null;loading.value=true;error.value='';try{const result=await $fetch<{row:RegistryRow;fullView:boolean}>(`/api/lab/reviewed-documents/records/${props.id}`,{retry:0});if(g!==generation)return;row.value=result.row;fullView.value=result.fullView;if(!result.fullView)tab.value='main';}catch(e:any){if(g===generation)error.value=e?.data?.data?.message||e?.data?.message||e?.message||'Не удалось открыть документ.';}finally{if(g===generation)loading.value=false;}}
onMounted(load);onBeforeUnmount(()=>{generation++;});
const status=computed(()=>REVIEWED_DOCUMENT_STATUSES.find(s=>s.key===row.value?.status)?.label||'—');
const fields=computed(()=>{const r=row.value;if(!r)return [];return [
  ['Договор / гарантийное письмо',r.contractObject?.contract.number||(r.guaranteeLetterNumber?`Гарантийное письмо № ${r.guaranteeLetterNumber}`:'—')],['Объект',r.object.name],['Дата входящего письма / задачи ОТД',r.incomingDate.split('-').reverse().join('.')],['№ входящего письма / задачи ОТД',r.incomingNumber],['Проверил',r.reviewers.map(x=>x.user.fullName||x.user.login||'—').join(', ')],['Подрядчик',r.contractor.name],['Поставщик смеси',r.supplier?.name||'—'],['Слой / конструктив',r.constructionLayer?.name||r.constructionLayerText||'—'],['Код документа / сверка',`${r.sequenceNumber} ${r.documentType.code}`],['Смесь / карта',r.mixtureDescription||'—'],['№ состава',r.compositionNumber||'—']];});
</script>
<template>
  <UModal :open="true" :dismissible="false" :close="false" :ui="{content:'space-lab-dialog w-[96vw] sm:max-w-[1280px] h-[88dvh] max-h-[94dvh] flex flex-col',body:'min-h-0 flex-1 overflow-auto p-0 sm:p-0',header:'shrink-0',footer:'shrink-0'}" :title="`Просмотр записи РРД № ${id}`">
    <template #header><div class="rrd-detail-header"><Icon name="streamline-freehand-color:office-stamp-document" size="25"/><h2>Просмотр записи РРД № {{ id }}</h2><UButton color="neutral" variant="ghost" icon="lucide:x" aria-label="Закрыть" @click="emit('close')"/></div></template>
    <template #body><div class="rrd-detail-body">
      <p v-if="loading" role="status">Загрузка…</p><div v-else-if="error"><p class="text-red-600 dark:text-red-400" role="alert">{{ error }}</p><UButton @click="load">Повторить</UButton></div>
      <template v-else-if="row">
        <div class="rrd-detail-tabs"><UButton :color="tab==='main'?'primary':'neutral'" :variant="tab==='main'?'solid':'outline'" @click="tab='main'">Основные сведения</UButton><UButton v-if="fullView" :color="tab==='materials'?'primary':'neutral'" :variant="tab==='materials'?'solid':'outline'" @click="tab='materials'">Материалы и производители</UButton><UButton :color="tab==='files'?'primary':'neutral'" :variant="tab==='files'?'solid':'outline'" @click="tab='files'">Документы</UButton></div>
        <div v-if="tab==='main'" class="rrd-detail-grid"><div v-for="f in fields" :key="f[0]" class="rrd-detail-field"><span>{{ f[0] }}</span><div>{{ f[1] }}</div></div><div class="rrd-detail-field"><span>Статус рассмотрения</span><strong :class="row.status==='RECOMMENDED'?'text-green-700 dark:text-green-400':'text-red-700 dark:text-red-400'">{{ status }}</strong></div><div class="rrd-detail-field rrd-wide"><span>Примечание</span><div>{{ row.note||'—' }}</div></div></div>
        <div v-else-if="tab==='materials'&&fullView"><table class="rrd-detail-table"><thead><tr><th>№</th><th>Материал</th><th>Производитель</th></tr></thead><tbody><tr v-for="m in row.materials||[]" :key="m.position"><td>{{ m.position }}</td><td>{{ m.material?.name||'—' }}</td><td>{{ m.manufacturer?.name||'—' }}</td></tr></tbody></table><p v-if="!row.materials?.length" class="text-sm mt-2">Материалы не указаны.</p></div>
        <p v-else-if="tab==='files'" class="text-sm">Работа с вложениями будет подключена на этапе v0.7.</p>
      </template>
    </div></template>
    <template #footer><div class="w-full flex justify-end"><UButton color="neutral" variant="outline" @click="emit('close')">Закрыть</UButton></div></template>
  </UModal>
</template>
<style scoped>
.rrd-detail-header{display:flex;align-items:center;gap:8px;width:100%}.rrd-detail-header h2{flex:1;font-size:16px;font-weight:600}.rrd-detail-body{padding:16px 20px;display:flex;flex-direction:column;gap:12px}.rrd-detail-tabs{display:flex;flex-wrap:wrap;gap:6px}.rrd-detail-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.rrd-detail-field{display:flex;flex-direction:column;gap:3px;min-width:0}.rrd-detail-field span{font-size:12px;color:var(--space-erg-muted,var(--ui-text-muted))}.rrd-detail-field div,.rrd-detail-field strong{font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere;border:1px solid var(--space-erg-line,var(--ui-border));border-radius:5px;padding:7px 9px;background:var(--space-erg-raised,var(--ui-bg-elevated))}.rrd-wide{grid-column:1/-1}.rrd-detail-table{width:100%;font-size:13px;border-collapse:collapse;table-layout:fixed}.rrd-detail-table th,.rrd-detail-table td{padding:7px 9px;border:1px solid var(--space-erg-line,var(--ui-border));text-align:left;overflow-wrap:anywhere}.rrd-detail-table th{background:var(--space-erg-raised,var(--ui-bg-elevated))}.rrd-detail-table th:first-child{width:48px}@media(max-width:700px){.rrd-detail-body{padding:12px}.rrd-detail-grid{grid-template-columns:1fr}}
</style>
