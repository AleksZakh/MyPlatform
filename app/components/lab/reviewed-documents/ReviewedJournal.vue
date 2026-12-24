<script setup lang="ts">
import {useReviewFeedback} from './reviewFeedback'
const {errors}=useReviewFeedback()
import { shortName } from '~~/shared/lab-reviewed-documents/registry';

import { onMounted, onBeforeUnmount, ref } from 'vue';
type Row = { id:number; timestamp:string; actorName:string; actorLogin:string|null; action:string; result:string|null; resourceKey:string|null; entityType:string|null; entityId:number|null; note:string|null; changes:unknown; afterData:unknown; beforeData:unknown };
const rows=ref<Row[]>([]), total=ref(0), page=ref(1), busy=ref(false), error=ref('');
let generation=0;
const actions:Record<string,string>={VIEW:'Просмотр',CREATE:'Создание',UPDATE:'Изменение',DELETE:'Удаление',EXPORT:'Экспорт',ARCHIVE:'Архивирование'};
const results:Record<string,string>={SUCCESS:'Успешно',DENIED:'Отказано',FAILED:'Ошибка'};
const formatDate=(s:string)=>new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',dateStyle:'short',timeStyle:'medium'}).format(new Date(s));
async function load(target=page.value){
  const current=++generation; busy.value=true; error.value='';
  try{ const data=await $fetch<{rows:Row[];total:number;page:number}>('/api/lab/reviewed-documents/journal',{query:{page:target},retry:0});
    if(current===generation){ rows.value=data.rows;total.value=data.total;page.value=data.page; }
  } catch(e:any){if(current===generation){rows.value=[];total.value=0;error.value=e?.statusCode===403?'Недостаточно прав на просмотр журнала РРД.':'Не удалось загрузить журнал РРД.';}}
  finally{if(current===generation)busy.value=false;}
}
onMounted(()=>void load()); onBeforeUnmount(()=>{generation++;});

errors(()=>error.value)
</script>
<template>
  <section class="rrd-journal" :aria-busy="busy">
    <header class="flex items-center justify-between gap-2 flex-wrap"><h2 class="font-semibold">Журнал событий РРД</h2><UButton icon="lucide:refresh-cw" color="neutral" variant="outline" :loading="busy" @click="load()">Обновить</UButton></header>
    <p class="text-xs text-muted">Данные общего журнала Space · время московское</p>
    <p v-if="error" role="alert" class="text-error">{{error}}</p>
    <div class="rrd-journal-scroll">
      <table><thead><tr><th>Дата и время</th><th>Сотрудник</th><th>Действие</th><th>Результат</th><th>Сведения</th></tr></thead>
      <tbody><tr v-for="row in rows" :key="row.id"><td class="whitespace-nowrap">{{formatDate(row.timestamp)}}</td><td>{{shortName(row.actorName)}}<div v-if="row.actorLogin && row.actorLogin!==row.actorName" class="text-xs text-muted">{{row.actorLogin}}</div></td><td>{{actions[row.action]||row.action}}</td><td :class="row.result==='DENIED'||row.result==='FAILED'?'text-error':''">{{results[row.result||'']||row.result||'—'}}</td><td>{{row.note||'—'}}<div v-if="row.entityId" class="text-xs text-muted">{{row.entityType}} № {{row.entityId}}</div><details v-if="row.changes||row.afterData||row.beforeData"><summary>Подробности</summary><pre>{{JSON.stringify({changes:row.changes,before:row.beforeData,after:row.afterData},null,2)}}</pre></details></td></tr>
      <tr v-if="!rows.length && !busy && !error"><td colspan="5">Событий пока нет.</td></tr></tbody></table>
    </div>
    <footer class="flex items-center justify-between gap-2 flex-wrap"><span>Всего: {{total}}</span><div class="flex items-center gap-2"><UButton size="sm" variant="outline" color="neutral" :disabled="busy||page<=1" @click="load(page-1)">Назад</UButton><span>Стр. {{page}}</span><UButton size="sm" variant="outline" color="neutral" :disabled="busy||page*50>=total" @click="load(page+1)">Далее</UButton></div></footer>
  </section>
</template>
<style scoped>
.rrd-journal{height:100%;min-height:0;display:flex;flex-direction:column;gap:8px;color:var(--space-erg-text,var(--ui-text));background:var(--space-erg-panel,var(--ui-bg));padding:8px;border-radius:6px}
.rrd-journal-scroll{flex:1;min-height:0;overflow:auto;border:1px solid var(--space-erg-line,var(--ui-border));border-radius:6px}
.rrd-journal table{width:100%;border-collapse:separate;border-spacing:0;font-size:12px;text-align:left}
.rrd-journal th,.rrd-journal td{padding:6px 8px;border-bottom:1px solid var(--space-erg-line,var(--ui-border));vertical-align:top}
.rrd-journal th{position:sticky;top:0;background:var(--space-erg-raised,var(--ui-bg-elevated));z-index:1}
.rrd-journal pre{white-space:pre-wrap;overflow-wrap:anywhere;max-width:460px}
</style>
