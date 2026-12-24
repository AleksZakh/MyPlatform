<script setup lang="ts">
import {useReviewFeedback} from './reviewFeedback'
const {notify,errors}=useReviewFeedback()
import ReviewSelect from './ReviewSelect.vue'
import { shortName } from '~~/shared/lab-reviewed-documents/registry';

import HistoricalReviewers from './HistoricalReviewers.vue';
import type {TemporaryGrant} from '~~/shared/lab-reviewed-documents/temporary-access';
const emit=defineEmits<{close:[]}>();
const data=ref<{today:string;candidateWarning:string|null;candidates:{id:number;name:string;eligible:boolean;reason:string|null}[];rows:TemporaryGrant[];limit:number}|null>(null),busy=ref(false),error=ref(''),editing=ref<TemporaryGrant|null>(null),userId=ref<number|null>(null),startsOn=ref(''),endsOn=ref('');
const eligibleCount=computed(()=>data.value?.candidates.filter(u=>u.eligible).length??0);
const canChoose=computed(()=>!!data.value?.candidates.some(u=>u.id===userId.value&&u.eligible));
const label={ACTIVE:'Действует',SCHEDULED:'Запланировано',EXPIRED:'Завершено',REVOKED:'Отозвано'};
const fmt=(v:string)=>v.split('-').reverse().join('.');
const msg=(e:any)=>e?.data?.data?.message||e?.data?.message||e?.message||'Операция не выполнена.';
function reset(){editing.value=null;userId.value=null;startsOn.value=data.value?.today||'';endsOn.value='';}
async function load(){busy.value=true;error.value='';try{data.value=await $fetch('/api/lab/reviewed-documents/temporary-access',{retry:0});reset();}catch(e){data.value=null;error.value=msg(e);}finally{busy.value=false;}}
onMounted(load);
function edit(row:TemporaryGrant){editing.value=row;userId.value=row.userId;startsOn.value=row.startsOn;endsOn.value=row.endsOn;error.value='';}
async function submit(body:object){busy.value=true;error.value='';try{await $fetch('/api/lab/reviewed-documents/temporary-access',{method:'POST',headers:{'x-space-rrd':'1'},body,retry:0});notify('Настройки доступа сохранены');await load();}catch(e){error.value=msg(e);}finally{busy.value=false;}}
function save(){if(!userId.value||!startsOn.value||!endsOn.value||(!editing.value&&!canChoose.value))return;void submit(editing.value?{operation:'update',id:editing.value.id,version:editing.value.version,startsOn:startsOn.value,endsOn:endsOn.value}:{operation:'create',userId:userId.value,startsOn:startsOn.value,endsOn:endsOn.value});}
function revoke(row:TemporaryGrant){if(window.confirm(`Досрочно отозвать замещение сотрудника ${shortName(row.userName)}?`))void submit({operation:'revoke',id:row.id,version:row.version});}

errors(()=>error.value)
</script>
<template>
 <UModal :open="true" :dismissible="false" :close="false" title="Настройки доступа РРД" :ui="{content:'space-lab-dialog sm:max-w-[1000px] max-h-[85dvh] flex flex-col',body:'min-h-0 overflow-auto p-0 sm:p-0'}">
  <template #body><div class="rrd-access-body">
   <HistoricalReviewers/>
   <h3 class="text-sm font-semibold">Временное замещение</h3>
   <p class="text-sm">Временный полный доступ к РРД предоставляется сотруднику центрального ОЛК с базовыми правами создания и просмотра. Даты включительные, по московскому времени. Права других разделов не меняются.</p>
   <p v-if="error" role="alert" class="text-red-600 dark:text-red-400">{{error}}</p>
   <p v-if="busy&&!data" role="status">Загрузка…</p>
   <template v-if="data">
    <p v-if="data.candidateWarning" class="text-sm text-amber-600 dark:text-amber-400">{{data.candidateWarning}}</p>
    <form class="rrd-grant-form" @submit.prevent="save">
     <h3 class="font-medium">{{editing?'Изменение периода':'Новое замещение'}}</h3>
     <div class="rrd-grant-grid">
      <label>Сотрудник ОЛК<ReviewSelect v-if="!editing" v-model="userId" class="w-full" label="Сотрудник ОЛК" :disabled="busy"
        :items="[{value:null,label:'Выберите сотрудника'},...data.candidates.map(u=>({value:u.id,label:shortName(u.name)+(u.reason?' — '+u.reason:''),search:u.name,disabled:!u.eligible}))]"/><span v-else class="rrd-readonly">{{shortName(editing.userName)}}</span></label>
      <label>Дата начала<input v-model="startsOn" type="date" required :min="editing?.state==='ACTIVE'?undefined:data.today" :disabled="busy||editing?.state==='ACTIVE'"/></label>
      <label>Дата окончания<input v-model="endsOn" type="date" required :min="startsOn>data.today?startsOn:data.today" :disabled="busy"/></label>
     </div>
     <div class="flex items-center gap-2 flex-wrap"><UButton type="submit" :loading="busy" :disabled="busy||!!data.candidateWarning||!userId||!startsOn||!endsOn||(!editing&&!canChoose)">{{editing?'Сохранить срок':'Назначить'}}</UButton><UButton v-if="editing" type="button" color="neutral" variant="outline" :disabled="busy" @click="reset">Отмена</UButton></div>
     <div v-if="!editing" class="text-sm space-y-1" role="status">
      <p>Найдено сотрудников ОЛК: {{data.candidates.length}}. Доступно для назначения: {{eligibleCount}}.</p>
      <p v-if="!data.candidates.length&&!data.candidateWarning">Нет активных учётных записей Space, сопоставленных с центральным ОЛК в AD. Проверьте кэш AD и доменные учётные записи.</p>
      <p v-else-if="data.candidates.length&&!eligibleCount" class="text-amber-700 dark:text-amber-400">Нет подходящих сотрудников. Причины указаны в списке. Для обычного сотрудника назначьте VIEW и CREATE ресурса «Реестр рассмотренной документации» в центре администрирования; не назначайте UPDATE и DELETE для временного замещения.</p>
      <p v-else-if="eligibleCount<data.candidates.length" class="text-xs">Недоступные сотрудники отображаются с причиной. Выбрать можно только подходящего сотрудника.</p>
     </div>
    </form>
    <div class="rrd-grant-scroll"><table><thead><tr><th>Сотрудник</th><th>Период (МСК)</th><th>Состояние</th><th>Назначил</th><th>Действия</th></tr></thead><tbody><tr v-for="row in data.rows" :key="row.id"><td>{{shortName(row.userName)}}</td><td>{{fmt(row.startsOn)}} — {{fmt(row.endsOn)}}</td><td>{{label[row.state]}}</td><td>{{shortName(row.issuerName)}}</td><td><div v-if="row.state==='ACTIVE'||row.state==='SCHEDULED'" class="flex gap-1 flex-wrap"><UButton size="xs" color="neutral" variant="outline" :disabled="busy||!!data.candidateWarning" @click="edit(row)">Срок</UButton><UButton size="xs" color="error" variant="outline" :disabled="busy" @click="revoke(row)">Отозвать</UButton></div><span v-else>—</span></td></tr></tbody></table><p v-if="!data.rows.length" class="p-3">Замещений пока нет.</p></div>
    <p class="text-xs">Все действующие и запланированные, последние {{data.limit}} завершённых/отозванных назначений; полная история действий сохраняется в журнале РРД. Постоянные права изменяются только в центре администрирования.</p>
   </template>
  </div></template>
  <template #footer><div class="flex justify-end gap-2 w-full"><UButton color="neutral" variant="outline" :disabled="busy" @click="load">Обновить</UButton><UButton color="neutral" :disabled="busy" @click="emit('close')">Закрыть</UButton></div></template>
 </UModal>
</template>
<style scoped>
.rrd-access-body{padding:16px 20px;display:flex;flex-direction:column;gap:12px;color:var(--space-erg-text,var(--ui-text))}.rrd-grant-form{display:flex;flex-direction:column;gap:8px;padding:12px;border:1px solid var(--space-erg-line,var(--ui-border));border-radius:6px;background:var(--space-erg-raised,var(--ui-bg-elevated))}.rrd-grant-grid{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,1.25fr) minmax(0,1.25fr);gap:10px}.rrd-grant-grid label{display:flex;flex-direction:column;gap:4px;font-size:13px;min-width:0}.rrd-grant-grid input,.rrd-grant-grid select,.rrd-readonly{width:100%;min-width:0;padding:6px 8px;border:1px solid var(--space-erg-line,var(--ui-border));background:var(--space-erg-panel,var(--ui-bg));color:inherit;border-radius:5px}.rrd-grant-scroll{overflow:auto;max-height:45vh;border:1px solid var(--space-erg-line,var(--ui-border));border-radius:6px}.rrd-grant-scroll table{border-collapse:collapse;width:100%;font-size:13px}.rrd-grant-scroll th,.rrd-grant-scroll td{text-align:left;padding:7px;border-bottom:1px solid var(--space-erg-line,var(--ui-border))}.rrd-grant-scroll th{position:sticky;top:0;background:var(--space-erg-raised,var(--ui-bg-elevated))}@media(max-width:700px){.rrd-grant-grid{grid-template-columns:1fr}.rrd-access-body{padding:12px}}
</style>
