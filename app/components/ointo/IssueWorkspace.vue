<script setup lang="ts">
import {onBeforeUnmount,onMounted,ref,shallowRef,watch} from 'vue'
import Modal from '../work/Modal.vue'
import LoanEditor from './LoanEditor.vue'
import {dueHint} from '~~/shared/ointo-returns'
import IssueEditor from './IssueEditor.vue'
import IssueDetails from './IssueDetails.vue'
import RegistryWorkspace from './RegistryWorkspace.vue'
import {OINTO_REGISTRY_RESOURCE as resource, displayRegistryDate as fmt} from '~~/shared/ointo-registry'
import {dueLabel,type IssuePage,type IssueRow} from '~~/shared/ointo-issues'
const route=useRoute()
const router=useRouter()
const action=ref<'RETURN'|'EXTEND'>()
const clock=(at:string)=>new Date(at).toLocaleString('ru-RU',{timeZone:'Europe/Moscow',dateStyle:'short',timeStyle:'short'})
const metrics=[{key:'active',name:'На руках'},{key:'overdue',name:'Просрочено'},{key:'today',name:'Вернуть сегодня'},{key:'soon',name:'Ближайшие 7 дней'}] as const
const registry=ref<InstanceType<typeof RegistryWorkspace>>()
const q=ref(''),mode=ref('all'),error=ref(''),notice=ref(''),cardError=ref('')
const allowed=ref(false),busy=ref(true),editing=ref(false)
const result=shallowRef<IssuePage>(),selected=shallowRef<IssueRow>()
let gen=0,timer:ReturnType<typeof setTimeout>|undefined
function finished(id:number){
  const issueId=selected.value?.id
  notice.value=(action.value==='RETURN'?'Возврат № '+id+' оформлен.':'Срок возврата продлён.')+' Выдача № '+issueId+'.'
  action.value=undefined;selected.value=undefined
  window.dispatchEvent(new Event('oito-loans-changed'))
  void load(result.value?.page,issueId)
}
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
  window.dispatchEvent(new Event('oito-loans-changed'))
  editing.value=false;q.value='';mode.value='all';notice.value='Выдача № '+id+' проведена.'
  void load(1,id)
}
async function open(id:number){
  cardError.value=''
  try{await registry.value?.openAsset(id)}
  catch{cardError.value='Не удалось открыть карточку оборудования.'}
}
function closeDocument(){
  selected.value=undefined
  if(route.query.loan){
    const query={...route.query}
    delete query.loan
    void router.replace({query})
  }
}
function linked(){
  const value=route.query.loan
  return typeof value==='string'&&/^[1-9]\d{0,9}$/.test(value)&&Number(value)<=2147483647?Number(value):undefined
}
watch(()=>route.query.loan,()=>{if(linked()&&!editing.value&&!action.value)void load(1,linked())})
function refresh(){
  if(!document.hidden&&!selected.value&&!editing.value&&!busy.value)void load(result.value?.page)
}
let refreshTimer:ReturnType<typeof setInterval>
onMounted(async()=>{
  void load(1,linked())
  refreshTimer=setInterval(refresh,300000)
  document.addEventListener('visibilitychange',refresh)
  try{
    const rights=await Promise.all(['CREATE','UPDATE'].map(action=>$fetch<{allowed:boolean}>('/api/access/check',{query:{resource,action}})))
    allowed.value=rights.every(r=>r.allowed)
  }catch{allowed.value=false}
})
onBeforeUnmount(()=>{++gen;clearTimeout(timer);clearInterval(refreshTimer);document.removeEventListener('visibilitychange',refresh)})
</script>
<template>
  <section class="issues">
    <header class="bar">
      <div><h1>Выдача</h1><span class="work-muted">Оборудование на руках и расход материалов</span></div>
      <button :disabled="busy" @click="load(result?.page)"><Icon name="lucide:refresh-cw"/> Обновить</button>
      <button v-if="allowed" :disabled="busy||!result" class="work-primary" @click="notice='';editing=true"><Icon name="lucide:package-minus"/> Новая выдача</button>
    </header>
    <div class="metrics" v-if="result?.counts" aria-label="Сроки по всем выдачам">
      <button v-for="m in metrics" :key="m.key" :aria-pressed="mode===m.key" @click="q='';mode=mode===m.key?'all':m.key">
        <span>{{ m.name }}</span><b :class="{attention:m.key==='overdue'&&result.counts[m.key]}">{{ result.counts[m.key] }}</b>
      </button>
    </div>
    <div class="filters">
      <label>Поиск<input type="search" v-model="q" maxlength="200" placeholder="Получатель, номер выдачи, код, инвентарный номер или партия"></label>
      <label>Показать<select v-model="mode"><option value="all">Все выдачи</option><option value="active">На руках, включая просроченные</option>
        <option value="partial">Частично возвращённые</option><option value="closed">Полностью возвращённые</option>
        <option value="soon">Ближайшие 7 дней</option><option value="today">Вернуть сегодня</option><option value="overdue">Просроченные</option><option value="materials">Расходные материалы</option></select></label>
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
            <small v-if="r.dueDate">{{ r.assets[0]?.code }} · На руках {{ r.outstanding }} из {{ r.assets.length }}</small>
            <small v-else>{{ r.location }} · Партий — {{ r.lots.length }}</small></td>
          <td>{{ r.dueDate?fmt(r.dueDate):'—' }}<small v-if="r.active&&r.dueDate&&r.dueDate!==result.today">{{ dueHint(r.dueDate,result.today) }}</small></td>
          <td><span class="state" :class="{late:r.active&&r.dueDate&&r.dueDate<result.today,today:r.active&&r.dueDate===result.today}">{{ dueLabel(r.dueDate,r.active,result.today) }}</span><small v-if="r.active&&r.outstanding<r.assets.length">Частичный возврат</small></td>
          <td>{{ r.actor }}</td>
        </tr></tbody>
      </table></div>
      <div class="bar"><span>Документов — {{ result.total }}</span><button :disabled="result.page<=1" @click="load(result.page-1)">Назад</button>
        {{ result.page }} / {{ result.pages }} <button :disabled="result.page>=result.pages" @click="load(result.page+1)">Далее</button></div>
    </template>
    <IssueEditor v-if="editing" @close="editing=false" @posted="posted"/>
    <Modal v-if="selected" wide grey-header expandable icon="lucide:package-minus" :title="'Выдача № '+selected.id+' от '+fmt(selected.day)"
      :subtitle="'Оформил '+selected.actor+' · '+new Date(selected.at).toLocaleTimeString('ru-RU',{timeZone:'Europe/Moscow'})+' мск'" @close="closeDocument">
      <IssueDetails :doc="selected" :manual="selected.manual" :note="selected.note" @open="open"/>
      <section v-if="selected.history?.length" class="history">
        <h3>История выдачи</h3>
        <small>Первоначальный срок · {{ fmt(selected.initialDue) }}</small>
        <article v-for="h in selected.history" :key="h.id">
          <strong>{{ h.due?'Продление':'Возврат' }} № {{ h.id }}</strong> · {{ clock(h.at) }} мск · {{ h.actor }}
          <div v-if="h.due">{{ fmt(h.previous) }} → {{ fmt(h.due) }}</div>
          <div v-else>Срок на дату возврата · {{ fmt(h.previous) }} · Принято {{ h.items.length }}</div>
          <small v-for="item in h.items" :key="item.id">{{ selected.assets.find(a=>a.id===item.id)?.code }} · Владелец после возврата — {{ item.holder }}</small>
          <p v-if="h.reason">{{ h.reason }}</p>
        </article>
      </section>
      <p v-if="cardError" role="alert" class="work-error">{{ cardError }}</p>
      <template #footer><b class="posted">{{ dueLabel(selected.dueDate,selected.active,result?.today||selected.day) }}</b>
        <template v-if="selected.active&&allowed">
          <button @click="action='EXTEND'">Продлить срок</button>
          <button class="work-primary" @click="action='RETURN'">Оформить возврат</button>
        </template>
        <button @click="closeDocument">Закрыть</button></template>
    </Modal>
    <LoanEditor v-if="selected&&action" :doc="selected" :mode="action" @close="action=undefined" @posted="finished"/>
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
.metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.metrics button{display:flex;align-items:center;justify-content:space-between;text-align:left;height:auto;padding:10px 14px;gap:6px;white-space:normal}
.metrics button[aria-pressed=true]{border-color:var(--work-accent);background:color-mix(in srgb,var(--work-accent) 8%,var(--work-panel))}
.metrics b{font-size:19px}.attention{color:#b42b1b}:global(html.dark .issues .attention){color:#ff9e89}
.history{margin-top:18px}.history article{padding:10px 0;border-top:1px solid var(--work-line);overflow-wrap:anywhere}.history p{white-space:pre-wrap;margin:4px 0}
@media(max-width:760px){.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>
