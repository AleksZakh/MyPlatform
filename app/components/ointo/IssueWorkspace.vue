<script setup lang="ts">
import {onBeforeUnmount,onMounted,ref,shallowRef,watch} from 'vue'
import Modal from '../work/Modal.vue'
import IssueEditor from './IssueEditor.vue'
import IssueDetails from './IssueDetails.vue'
import RegistryWorkspace from './RegistryWorkspace.vue'
import {OINTO_REGISTRY_RESOURCE as resource, displayRegistryDate as fmt} from '~~/shared/ointo-registry'
import {dueLabel,type IssuePage,type IssueRow} from '~~/shared/ointo-issues'
const registry=ref<InstanceType<typeof RegistryWorkspace>>()
const q=ref(''),mode=ref('all'),error=ref(''),notice=ref(''),cardError=ref('')
const allowed=ref(false),busy=ref(true),editing=ref(false)
const result=shallowRef<IssuePage>(),selected=shallowRef<IssueRow>()
let gen=0,timer:ReturnType<typeof setTimeout>|undefined
function select(doc:IssueRow){cardError.value='';selected.value=doc}
async function load(page=1,postedId?:number){
  clearTimeout(timer)
  busy.value=true;error.value=''
  const stamp=++gen
  try{
    const data=await $fetch<IssuePage>('/api/ointo/issues',{query:{page,q:q.value,mode:mode.value},retry:0})
    if(stamp!==gen)return
    result.value=data
    if(postedId){
      const row=data.rows.find(r=>r.id===postedId)||
        (await $fetch<IssuePage>('/api/ointo/issues',{query:{id:postedId},retry:0})).rows[0]
      if(stamp===gen&&row)select(row)
    }
  }catch(e:any){
    if(stamp!==gen)return
    result.value=undefined
    if(e?.response?.status===403){allowed.value=false;selected.value=undefined}
    error.value='Не удалось получить журнал. Проверьте доступ и обновите страницу.'
  }finally{if(stamp===gen)busy.value=false}
}
watch([q,mode],()=>{clearTimeout(timer);++gen;busy.value=true;timer=setTimeout(()=>load(),250)},{flush:'sync'})
function posted(id:number){
  editing.value=false;q.value='';mode.value='all';notice.value='Выдача № '+id+' проведена.'
  void load(1,id)
}
async function open(id:number){
  cardError.value=''
  try{await registry.value?.openAsset(id)}
  catch{cardError.value='Не удалось открыть карточку оборудования.'}
}
onMounted(async()=>{
  void load()
  try{
    const rights=await Promise.all(['CREATE','UPDATE'].map(action=>$fetch<{allowed:boolean}>('/api/access/check',{query:{resource,action}})))
    allowed.value=rights.every(r=>r.allowed)
  }catch{allowed.value=false}
})
onBeforeUnmount(()=>{++gen;clearTimeout(timer)})
</script>
<template>
  <section class="issues">
    <header class="bar">
      <div><h1>Выдача</h1><span class="work-muted">Оборудование на руках и расход материалов</span></div>
      <button :disabled="busy" @click="load(result?.page)"><Icon name="lucide:refresh-cw"/> Обновить</button>
      <button v-if="allowed" :disabled="busy||!result" class="work-primary" @click="notice='';editing=true"><Icon name="lucide:package-minus"/> Новая выдача</button>
    </header>
    <div class="filters">
      <label>Поиск<input type="search" v-model="q" maxlength="200" placeholder="Получатель, номер выдачи, код, инвентарный номер или партия"></label>
      <label>Показать<select v-model="mode"><option value="all">Все выдачи</option><option value="active">На руках, включая просроченные</option>
        <option value="today">Вернуть сегодня</option><option value="overdue">Просроченные</option><option value="materials">Расходные материалы</option></select></label>
      <button @click="q='';mode='all'">Сбросить</button>
    </div>
    <strong v-if="notice" role="status">{{ notice }}</strong>
    <div v-if="error" role="alert" class="work-error">{{ error }}</div>
    <div v-else-if="busy" class="empty">Загрузка…</div>
    <div v-else-if="!result?.total" class="empty">{{ q||mode!=='all'?'По заданным условиям ничего не найдено.':'Выдач пока нет.' }}</div>
    <template v-else>
      <div class="listing"><table>
        <thead><tr><th>№ и дата выдачи</th><th>Получатель</th><th>Оборудование или материал</th><th>Срок возврата</th><th>Состояние</th><th>Оформил</th></tr></thead>
        <tbody><tr v-for="r in result.rows" :key="r.id">
          <td><button class="jump" @click="select(r)">№ {{ r.id }}</button><small>{{ fmt(r.day) }}</small></td>
          <td>{{ r.recipient }}</td>
          <td><button class="jump" @click="select(r)">{{ r.assets[0]?.name||r.lots[0]?.name }}</button>
            <small v-if="r.dueDate">{{ r.assets[0]?.code }} · Экземпляров — {{ r.assets.length }}</small>
            <small v-else>{{ r.location }} · Партий — {{ r.lots.length }}</small></td>
          <td>{{ r.dueDate?fmt(r.dueDate):'—' }}</td>
          <td><span class="state" :class="{late:r.active&&r.dueDate&&r.dueDate<result.today,today:r.active&&r.dueDate===result.today}">{{ dueLabel(r.dueDate,r.active,result.today) }}</span></td>
          <td>{{ r.actor }}</td>
        </tr></tbody>
      </table></div>
      <div class="bar"><span>Документов — {{ result.total }}</span><button :disabled="result.page<=1" @click="load(result.page-1)">Назад</button>
        {{ result.page }} / {{ result.pages }} <button :disabled="result.page>=result.pages" @click="load(result.page+1)">Далее</button></div>
    </template>
    <IssueEditor v-if="editing" @close="editing=false" @posted="posted"/>
    <Modal v-if="selected" wide grey-header expandable icon="lucide:package-minus" :title="'Выдача № '+selected.id+' от '+fmt(selected.day)"
      :subtitle="'Оформил '+selected.actor+' · '+new Date(selected.at).toLocaleTimeString('ru-RU',{timeZone:'Europe/Moscow'})+' мск'" @close="selected=undefined">
      <IssueDetails :doc="selected" :manual="selected.manual" :note="selected.note" @open="open"/>
      <p v-if="cardError" role="alert" class="work-error">{{ cardError }}</p>
      <template #footer><b class="posted">{{ dueLabel(selected.dueDate,selected.active,result?.today||selected.day) }}</b><button @click="selected=undefined">Закрыть</button></template>
    </Modal>
    <RegistryWorkspace v-if="selected" card-only ref="registry"/>
  </section>
</template>
<style scoped>
.issues{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;font-size:13px}
.bar{display:flex;align-items:center;gap:9px;flex-wrap:wrap}.bar>:first-child,.posted{margin-right:auto}
.bar button{display:inline-flex;align-items:center;gap:7px}
.filters,.facts{display:grid;gap:12px;align-items:end;padding:14px;background:color-mix(in srgb,var(--work-accent) 5%,var(--work-panel));border:1px solid var(--work-line);border-radius:9px}
.listing{overflow:auto;border:1px solid var(--work-line);border-radius:8px}
.listing table{width:100%;min-width:830px;border-collapse:collapse;background:var(--work-panel);font-size:13px}
.listing th,.listing td{padding:9px 12px;text-align:left;border-bottom:1px solid var(--work-line);max-width:270px;overflow-wrap:anywhere;vertical-align:top}
.listing th{background:var(--work-bg);white-space:nowrap}
.listing tr:hover{background:color-mix(in srgb,var(--work-accent) 5%,var(--work-panel))}
small{display:block;color:var(--work-muted);font-size:12px}
.listing .jump{border:none;background:transparent;padding:0;color:var(--work-accent);font-weight:600;text-align:left;overflow-wrap:anywhere}
.filters{grid-template-columns:minmax(230px,1fr) minmax(265px,30%) auto}
.filters label{display:grid;gap:5px}
.state{display:inline-block;padding:4px 8px;background:var(--work-bg);border-radius:6px;white-space:nowrap}
.state.late{background:#ffe4df;color:#9d2812}.state.today{background:#fff0cb;color:#824306}
.empty{padding:42px;text-align:center;border:1px dashed var(--work-line);border-radius:9px}
@media(max-width:740px){.filters{grid-template-columns:1fr}}
</style>
