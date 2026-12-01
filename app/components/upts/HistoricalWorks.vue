<script setup lang="ts">
import {ref,onMounted,computed} from 'vue';
import Modal from '../work/Modal.vue';
import DocumentBadge from './DocumentBadge.vue';
import {HISTORY_STATES,HISTORY_ROLES,historyPerson,type HistoryWork,type ObjectHistory} from '~~/shared/types/upts-history';
const props=defineProps<{contractId:number}>();
const data=ref<ObjectHistory|null>(null),busy=ref(false),error=ref(''),selected=ref<HistoryWork|null>(null);
const day=(s?:string|null)=>s?String(s).slice(0,10).split('-').reverse().join('.'):'—';
const people=(w:HistoryWork)=>[...new Set(w.snapshot.specificAssignments.map(historyPerson))].join('; ')||'Не указан для этой работы';
const result=(w:HistoryWork)=>[...w.snapshot.documents.map(d=>[d.title,d.number,day(d.documentDate)==='—'?'':day(d.documentDate)].filter(Boolean).join(' · ')),...w.snapshot.submissions.map(s=>s.number).filter(Boolean)].join('; ')||'Сведения в Битрикс';
const dates=(w:HistoryWork)=>[...new Set([...w.snapshot.events.map(e=>e.occurredOn),...w.snapshot.documents.map(d=>d.documentDate),...w.snapshot.submissions.map(s=>s.submittedOn)].filter((v):v is string=>!!v).map(v=>v.slice(0,10)))].sort().map(day).join('; ')||'—';
const counts=computed(()=>Object.entries(HISTORY_STATES).map(([key,label])=>({label,count:data.value?.items.filter(w=>w.historicalState===key).length||0})));
function groups(w:HistoryWork){const map=new Map<string,number>(),seen=new Set<string>();for(const r of w.resources){if(r.file&&!seen.has(r.file.id)){seen.add(r.file.id);const k=r.file.documentType||'Иное';map.set(k,(map.get(k)||0)+1);}}return [...map].map(([type,count])=>({type,count}));}
async function load(){busy.value=true;error.value='';try{data.value=await $fetch<ObjectHistory>(`/api/upts/contracts/${props.contractId}/history`);}catch(e:any){error.value=e.data?.message||'Не удалось загрузить историю работ.';}finally{busy.value=false;}}
async function openWork(w:HistoryWork){busy.value=true;error.value='';try{const v=await $fetch<ObjectHistory>(`/api/upts/contracts/${props.contractId}/history/${w.id}`);selected.value=v.items[0]||null;}catch(e:any){error.value=e.data?.message||'Не удалось открыть историческую работу.';}finally{busy.value=false;}}
onMounted(load);
</script>
<template>
 <section class="upts-history">
  <p v-if="busy" class="work-muted" role="status">Загрузка истории Битрикс…</p>
  <p v-if="error" class="work-error" role="alert">{{ error }} <button type="button" @click="load">Повторить</button></p>
  <details v-if="data?.items.length" open>
   <summary>История Битрикс · {{ data.items.length }} работ</summary>
   <p class="history-note">Даты и результаты перенесены из Битрикс. Исторические работы не запускают текущую последовательность работ и уведомления.</p>
   <div class="history-states"><span v-for="c in counts" :key="c.label">{{ c.label }}: <b>{{ c.count }}</b></span></div>
   <table class="history-table"><thead><tr><th>№</th><th>Работа</th><th>Историческое состояние</th><th>Исполнитель по источнику</th><th>Даты по источнику</th><th>Результат</th><th>Файлы</th></tr></thead>
    <tbody><tr v-for="(w,i) in data.items" :key="w.id"><td>{{ i+1 }}</td><td><button class="history-link" type="button" :disabled="busy" @click="openWork(w)">{{ w.title }}</button></td><td><span :class="['history-state',w.historicalState]">{{ HISTORY_STATES[w.historicalState] }}</span></td><td>{{ people(w) }}</td><td>{{ dates(w) }}</td><td class="history-result">{{ result(w) }}</td><td><button v-for="g in groups(w)" :key="g.type" class="history-file" type="button" :aria-label="g.type+': '+g.count+'. Открыть историческую работу'" :disabled="busy" @click="openWork(w)"><DocumentBadge :type="g.type" :count="g.count" /></button><small v-if="w.resources.some(r=>!r.file)">Есть недоступные файлы</small></td></tr></tbody>
   </table>
  </details>
  <p v-else-if="data&&!busy" class="work-muted">Исторические работы ещё не восстановлены либо в источнике нет сведений для их создания.</p>
 </section>
 <Modal v-if="selected&&data" :title="selected.title" grey-header @close="selected=null">
  <div class="history-card">
   <p><b>История Битрикс</b> · запись № {{ selected.snapshot.externalId }}</p>
   <p :class="['history-state',selected.historicalState]">{{ HISTORY_STATES[selected.historicalState] }}</p>
   <p class="history-note">Это исходные сведения о прошлой работе. Текущий статус и плановые сроки по ним автоматически не назначаются.</p>
   <dl><template v-for="(value,label) in selected.snapshot.sourceContext" :key="label"><template v-if="value"><dt>{{ label }}</dt><dd>{{ value }}</dd></template></template></dl>
   <h3>Исполнитель по источнику</h3><p v-if="!selected.snapshot.specificAssignments.length">Для этой работы не указан.</p>
   <p v-for="a in selected.snapshot.specificAssignments" :key="a.id">{{ historyPerson(a) }} · {{ HISTORY_ROLES[a.role]||a.role }}<span v-if="a.user&&a.user.status!=='ACTIVE'"> · неактивная учётная запись</span></p>
   <details v-if="selected.snapshot.generalAssignments.length"><summary>Ответственные за объект в Битрикс</summary><p v-for="a in selected.snapshot.generalAssignments" :key="a.id">{{ historyPerson(a) }} · {{ HISTORY_ROLES[a.role]||a.role }}</p></details>
   <h3>Даты и результаты</h3>
   <p v-for="e in selected.snapshot.events" :key="e.id">{{ e.sourceField.replace(/#\d+$/,'') }}: <b>{{ day(e.occurredOn) }}</b></p>
   <p v-for="d in selected.snapshot.documents" :key="d.id">{{ d.title }}<template v-if="d.number"> · № {{ d.number }}</template><template v-if="d.documentDate"> · {{ day(d.documentDate) }}</template></p>
   <p v-for="s in selected.snapshot.submissions" :key="s.id">Заявление<template v-if="s.number"> № {{ s.number }}</template><template v-if="s.recipient"> · {{ s.recipient }}</template><template v-if="s.submittedOn"> · {{ day(s.submittedOn) }}</template></p>
   <h3>Файлы</h3><p v-if="!selected.resources.length">Прямых связей с файлами этой работы в источнике нет. Общие документы доступны в разделе «Документы объекта».</p>
   <ul v-else><li v-for="r in selected.resources" :key="r.id"><a v-if="r.file" :href="`/api/work/projects/${data.projectId}/files/${r.file.id}`" download>{{ r.file.name }}</a><span v-else>{{ r.sourceField.replace(/#\d+$/,'') }} — локальный файл пока недоступен</span></li></ul>
   <template v-if="selected.snapshot.reasons.length"><h3>Примечания к восстановлению</h3><ul><li v-for="reason in selected.snapshot.reasons" :key="reason">{{ reason }}</li></ul></template>
   <p v-if="selected.snapshot.definition" class="history-note">Соответствие в библиотеке: {{ selected.snapshot.definition.name }}. Библиотечная последовательность не запускалась.</p>
   <div class="work-actions"><button type="button" @click="selected=null">Закрыть</button></div>
  </div>
 </Modal>
</template>
<style scoped>
.upts-history{margin-top:12px}.upts-history summary{cursor:pointer;padding:9px 12px;border:1px solid var(--work-line);background:var(--work-panel);border-radius:6px;font-weight:600}.history-note{font-size:12px;color:var(--work-muted);margin:8px 0}.history-states{display:flex;flex-wrap:wrap;gap:8px 20px;font-size:12px;margin:10px 0}.history-table{width:100%;min-width:1000px;border-collapse:collapse;table-layout:fixed}.history-table th,.history-table td{padding:6px;border-bottom:1px solid var(--work-line);vertical-align:top;overflow-wrap:anywhere;font-size:12px;text-align:left}.history-table th:nth-child(1){width:32px}.history-table th:nth-child(2){width:21%}.history-table th:nth-child(3){width:15%}.history-table th:nth-child(4){width:16%}.history-table th:nth-child(5){width:90px}.history-table th:nth-child(7){width:17%}.history-link,.history-file{border:0;background:none;color:var(--work-accent);padding:0;text-align:left;cursor:pointer}.history-file{margin:2px 8px 5px 0}.history-state{display:inline-block;padding:3px 6px;border-radius:4px;border:1px solid var(--work-line)}.history-state.REVIEW_REQUIRED{border-color:#c78c30}.history-state.COMPLETION_REPORTED{border-color:#539778}.history-card{padding:8px;overflow-wrap:anywhere}.history-card h3{font-size:15px;margin:18px 0 8px}.history-card dl{display:grid;grid-template-columns:1fr 2fr;gap:4px 12px}.history-card dd{margin:0}.history-card p,.history-card li,.history-card dl{font-size:13px}.history-card li{margin:6px 0}.history-card a{color:var(--work-accent)}
</style>
