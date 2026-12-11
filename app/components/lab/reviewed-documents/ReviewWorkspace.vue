<script setup lang="ts">
import CreateReview from './CreateReview.vue';
import { REVIEWED_DOCUMENTS_TITLE, REVIEWED_DOCUMENTS_RESOURCE, REVIEWED_DOCUMENT_STATUSES } from '~~/shared/lab-reviewed-documents/catalog';

type Row={id:number;sequenceNumber:number;incomingDate:string;incomingNumber:string;status:string;guaranteeLetterNumber:string|null;object:{name:string};contractObject:{contract:{number:string}}|null;documentType:{code:string};contractor:{name:string};supplier:{name:string}|null;constructionLayer:{name:string}|null;constructionLayerText:string|null;mixtureDescription:string|null;compositionNumber:string|null;note:string|null;materials?:{position:number;material:{name:string}|null;manufacturer:{name:string}|null}[];reviewers:{user:{fullName:string|null;login:string|null}}[]};
const rows=ref<Row[]>([]),total=ref(0),page=ref(1),pageSize=ref(25),loading=ref(false),canCreate=ref(false),fullView=ref(false),showCreate=ref(false),error=ref(''),notice=ref('');let generation=0;
const pages=computed(()=>Math.max(1,Math.ceil(total.value/pageSize.value)));
async function load(){const g=++generation;loading.value=true;error.value='';try{const result=await $fetch<{rows:Row[];total:number;fullView:boolean}>('/api/lab/reviewed-documents/records',{query:{page:page.value,pageSize:pageSize.value},retry:0});if(g!==generation)return;total.value=result.total;if(page.value>pages.value){page.value=pages.value;return;}rows.value=result.rows;fullView.value=result.fullView;}catch(e:any){if(g===generation){rows.value=[];error.value=e?.data?.data?.message||e?.data?.message||e?.message||'Не удалось загрузить реестр.';}}finally{if(g===generation)loading.value=false;}}
onMounted(async()=>{void load();try{const r=await $fetch<{allowed:boolean}>('/api/access/check',{query:{resource:REVIEWED_DOCUMENTS_RESOURCE,action:'CREATE'},retry:0});canCreate.value=r.allowed;}catch{canCreate.value=false;}});
onBeforeUnmount(()=>{generation++;});watch(page,load);watch(pageSize,()=>{if(page.value!==1)page.value=1;else void load();});
function saved(r:{id:number;sequenceNumber:number;code:string}){showCreate.value=false;notice.value=`Запись сохранена: ${r.sequenceNumber} ${r.code} (ID ${r.id}).`;if(page.value!==1)page.value=1;else void load();}
const formatDate=(date:string)=>date.split('-').reverse().join('.');
const statusLabel=(key:string)=>REVIEWED_DOCUMENT_STATUSES.find(x=>x.key===key)?.label||key;
const columns = computed(()=> [
  { label: 'ID', width: 68 },
  { label: 'Договор / гарантийное письмо', width: 210 },
  { label: 'Объект', width: 290 },
  { label: 'Дата входящего письма / задачи ОТД', width: 158 },
  { label: '№ входящего письма / задачи ОТД', width: 170 },
  { label: 'Проверил', width: 165 },
  { label: 'Поставщик смеси', width: 180 },
  { label: 'Подрядчик', width: 180 },
  { label: 'Слой / конструктив', width: 180 },
  { label: 'Смесь / карта', width: 180 },
  { label: 'Код документа / сверка', width: 130 },
  { label: '№ состава', width: 145 },
  ...(fullView.value?[{label:'Материал',width:210},{label:'Производитель',width:210}]:[]),
  { label: 'Статус рассмотрения', width: 155 },
  { label: 'Примечание', width: 220 },
]);
</script>

<template>
  <section class="rrd-workspace" :aria-label="REVIEWED_DOCUMENTS_TITLE">
    <header class="rrd-header">
      <div class="rrd-heading">
        <Icon name="streamline-freehand-color:office-stamp-document" size="22" aria-hidden="true" />
        <h1>{{ REVIEWED_DOCUMENTS_TITLE }}</h1>
      </div>
      <div class="rrd-tools" aria-label="Функции реестра">
        <UButton v-if="canCreate" icon="lucide:plus" color="primary" @click="showCreate=true">Создать запись</UButton>
        <UButton icon="lucide:refresh-cw" color="neutral" variant="outline" :disabled="loading" @click="load">Обновить</UButton>
        <UButton icon="lucide:filter" color="neutral" variant="outline" disabled>Фильтры</UButton>
        <UButton icon="lucide:download" color="neutral" variant="outline" disabled>Excel</UButton>
      </div>
    </header>
    <div class="rrd-notice" role="status">
      <Icon name="lucide:info" size="18" aria-hidden="true" />
      <span>{{ notice || 'Создание записей доступно. Расширенный реестр, редактирование и вложения — следующие этапы.' }}</span>
    </div>
    <div class="rrd-table-scroll" tabindex="0" aria-label="Записи реестра">
      <table class="rrd-table" :style="{width:`${columns.reduce((sum,c)=>sum+c.width,0)}px`}">
        <colgroup>
          <col v-for="column in columns" :key="column.label" :style="{ width: `${column.width}px` }" />
        </colgroup>
        <thead><tr><th v-for="column in columns" :key="column.label" scope="col">{{ column.label }}</th></tr></thead>
        <tbody><tr v-for="r in rows" :key="r.id"><td>{{ r.id }}</td><td>{{ r.contractObject?.contract.number || r.guaranteeLetterNumber || '—' }}</td><td>{{ r.object.name }}</td><td>{{ formatDate(r.incomingDate) }}</td><td>{{ r.incomingNumber }}</td><td>{{ r.reviewers.map(x=>x.user.fullName||x.user.login).join(', ') }}</td><td>{{ r.supplier?.name||'—' }}</td><td>{{ r.contractor.name }}</td><td>{{ r.constructionLayer?.name||r.constructionLayerText||'—' }}</td><td>{{ r.mixtureDescription||'—' }}</td><td>{{ r.sequenceNumber }} {{ r.documentType.code }}</td><td>{{ r.compositionNumber||'—' }}</td><td v-if="fullView"><div v-for="m in r.materials||[]" :key="m.position">{{ m.position }}. {{ m.material?.name||'—' }}</div><span v-if="!r.materials?.length">—</span></td><td v-if="fullView"><div v-for="m in r.materials||[]" :key="m.position">{{ m.position }}. {{ m.manufacturer?.name||'—' }}</div><span v-if="!r.materials?.length">—</span></td><td :class="r.status==='RECOMMENDED'?'text-green-700 dark:text-green-400':'text-red-700 dark:text-red-400'">{{ statusLabel(r.status) }}</td><td>{{ r.note||'—' }}</td></tr></tbody>
      </table>
      <div v-if="loading||error||!rows.length" class="rrd-empty"><p v-if="loading">Загрузка…</p><p v-else-if="error" role="alert">{{ error }}</p><p v-else>Записей пока нет.</p></div>
    </div>
    <div class="rrd-pagination"><span>Всего: {{ total }}</span><label>На странице: <select v-model.number="pageSize"><option v-for="n in [10,25,50]" :key="n" :value="n">{{ n }}</option></select></label><UButton size="xs" variant="outline" :disabled="loading||page<=1" @click="page--">Назад</UButton><span>{{ page }} / {{ pages }}</span><UButton size="xs" variant="outline" :disabled="loading||page>=pages" @click="page++">Вперёд</UButton></div>
    <CreateReview v-if="showCreate" @close="showCreate=false" @saved="saved"/>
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
.rrd-table-scroll{flex:1;min-width:0;min-height:0;overflow:auto;position:relative;border:1px solid var(--space-erg-line,var(--ui-border));border-radius:6px;scrollbar-width:thin}
.rrd-table{table-layout:fixed;width:2556px;border-collapse:separate;border-spacing:0;font-size:12px}
.rrd-table th{position:sticky;top:0;z-index:1;text-align:left;vertical-align:middle;padding:8px;line-height:1.4;white-space:normal;overflow-wrap:anywhere;border-bottom:1px solid var(--space-erg-line,var(--ui-border));border-right:1px solid var(--space-erg-line,var(--ui-border));background:var(--space-erg-raised,var(--ui-bg-elevated));font-weight:600}
.rrd-empty{position:sticky;left:0;width:100%;display:flex;flex-direction:column;align-items:center;gap:7px;padding:42px 12px;text-align:center;color:var(--space-erg-muted,var(--ui-text-muted));font-size:13px}
.rrd-empty p{font-weight:600;margin:0;color:var(--space-erg-text,var(--ui-text))}
@media(max-width:900px){.rrd-heading h1{font-size:14px}.rrd-empty{padding-top:24px}}
.rrd-table td{padding:7px 8px;border-bottom:1px solid var(--space-erg-line,var(--ui-border));vertical-align:top;overflow-wrap:anywhere}.rrd-pagination{display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;font-size:12px}.rrd-pagination select{border:1px solid var(--ui-border);border-radius:4px;padding:3px;background:var(--ui-bg)}
</style>
