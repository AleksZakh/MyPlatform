<script setup lang="ts">
import {computed,ref,shallowRef,watch,onMounted,onBeforeUnmount} from 'vue'
import TripDateInput from '../diagnostic/trips/TripDateInput.vue'
import Modal from '../work/Modal.vue'
import ReceiptEditor from './ReceiptEditor.vue'
import RegistryWorkspace from './RegistryWorkspace.vue'
import {tripDay} from '~~/shared/utils/diagnostic-trips'
import {displayRegistryDate as fmt,OINTO_REGISTRY_RESOURCE} from '~~/shared/ointo-registry'
import type {JournalPage,ReceiptView} from '~~/shared/ointo-receipts'
const registry=ref<InstanceType<typeof RegistryWorkspace>>()
const query=ref(''),from=ref(''),to=ref(''),mode=ref('all'),page=ref(1)
const busy=ref(true),error=ref(''),notice=ref(''),allowed=ref(false),editing=ref(false)
const result=shallowRef<JournalPage>(),selected=shallowRef<ReceiptView>(),cardError=ref('')
const pages=computed(()=>Math.max(1,Math.ceil((result.value?.total||0)/(result.value?.size||25))))
const number=(v:string|null)=>v==null?'—':v.replace('.',',')
const timestamp=(v:string)=>new Date(v).toLocaleString('ru-RU',{timeZone:'Europe/Moscow',dateStyle:'short',timeStyle:'short'})
let token=0,timer:ReturnType<typeof setTimeout>|undefined
async function load(target=page.value){
  clearTimeout(timer)
  const stamp=++token
  error.value=''
  busy.value=true
  try{
    if((from.value&&!tripDay(from.value))||(to.value&&!tripDay(to.value))||(from.value&&to.value&&from.value>to.value)){
      error.value='Проверьте даты периода.';result.value=undefined;return
    }
    const data=await $fetch<JournalPage>('/api/ointo/receipts',{retry:0,query:{
      q:query.value,mode:mode.value,from:from.value,to:to.value,page:target}})
    if(stamp!==token)return
    result.value=data;page.value=data.page
  }catch(e:any){
    if(stamp!==token)return
    result.value=undefined
    if(e?.response?.status===403){allowed.value=false;selected.value=undefined}
    error.value='Не удалось загрузить поступления. Проверьте доступ и повторите запрос.'
  }finally{if(stamp===token)busy.value=false}
}
function reset(){query.value='';from.value='';to.value='';mode.value='all'}
watch([query,from,to,mode],()=>{++token;busy.value=true;clearTimeout(timer);timer=setTimeout(()=>load(1),280)},{flush:'sync'})
onMounted(async()=>{
  void load()
  try{allowed.value=(await $fetch<{allowed:boolean}>('/api/access/check',{query:{resource:OINTO_REGISTRY_RESOURCE,action:'CREATE'}})).allowed}
  catch{allowed.value=false}
})
onBeforeUnmount(()=>{++token;clearTimeout(timer)})
async function posted(id:number){
  editing.value=false;reset()
  notice.value='Поступление № '+id+' проведено.'
  await load(1)
  let saved=result.value?.rows.find(x=>x.id===id)
  if(!saved&&result.value&&!busy.value&&!editing.value){
    const stamp=token
    try{
      const data=await $fetch<JournalPage>('/api/ointo/receipts',{retry:0,query:{id}})
      if(stamp!==token||editing.value||selected.value)return
      saved=data.rows.find(x=>x.id===id)
    }catch{return}
  }
  if(saved){selected.value=saved;cardError.value=''}
}
async function open(id:number){
  cardError.value=''
  try{await registry.value?.openAsset(id)}
  catch{cardError.value='Не удалось открыть карточку оборудования.'}
}
</script>
<template>
  <section class="receipts">
    <header class="bar"><div><h1>Поступление</h1><span class="work-muted">Журнал проведённых документов</span></div>
      <button type="button" @click="load()" :disabled="busy"><Icon name="lucide:refresh-cw"/> Обновить</button>
      <button v-if="allowed" type="button" class="work-primary" @click="notice='';editing=true"><Icon name="lucide:plus"/> Новое поступление</button>
    </header>
    <div class="filters">
      <label>Поиск<input type="search" placeholder="Документ, поставщик, оборудование, партия или МОЛ" v-model="query" maxlength="200"></label>
      <label>Состав документа<select v-model="mode"><option value="all">Все поступления</option><option value="serial">С оборудованием</option><option value="lots">С партиями</option></select></label>
      <label>С<TripDateInput v-model="from" label="Начало периода"/></label>
      <label>По<TripDateInput v-model="to" label="Конец периода"/></label>
      <button type="button" @click="reset">Сбросить</button>
    </div>
    <p v-if="notice" class="success" role="status">{{ notice }}</p>
    <div v-if="error" role="alert" class="work-error">{{ error }}</div>
    <p v-else-if="busy" role="status">Загружаем поступления…</p>
    <div v-else-if="!result?.rows.length" class="empty">
      <Icon name="lucide:package-open" size="32"/>
      <h3>{{ query||from||to||mode!=='all'?'Документов по этим условиям нет':'Поступлений пока нет' }}</h3>
      <p v-if="!query&&!from&&!to&&mode==='all'">Здесь появятся новые поступления оборудования и материалов. Ранее внесённое имущество доступно в реестре.</p>
    </div>
    <template v-else>
      <div class="listing">
        <table><thead><tr><th>№ · Дата</th><th>Документ и поставщик</th><th>Состав</th><th>Место хранения</th><th>МОЛ</th><th>Провёл</th></tr></thead>
          <tbody><tr v-for="r in result.rows" :key="r.id" @dblclick="selected=r;cardError=''">
            <td><button type="button" class="jump" @click="selected=r;cardError=''">№ {{ r.id }}</button><small>{{ fmt(r.receivedOn) }}</small></td>
            <td>{{ r.documentNo||'Без номера' }}<small>{{ r.supplier||'—' }}</small></td>
            <td>{{ r.lines[0]?.itemName }}<small>Позиций — {{ r.lines.length }} · Партий — {{ r.lines.filter(l=>!!l.lotNo).length }}</small></td>
            <td>{{ r.location }}</td><td>{{ r.mol }}</td><td>{{ r.actor }}<small>{{ timestamp(r.postedAt) }} мск</small></td>
          </tr></tbody>
        </table>
      </div>
      <div class="bar"><span>Документов — {{ result.total }}</span><button :disabled="page===1" @click="load(page-1)">Назад</button>
        <span>{{ page }} / {{ pages }}</span><button :disabled="page>=pages" @click="load(page+1)">Далее</button></div>
    </template>
    <ReceiptEditor v-if="editing" @close="editing=false" @posted="posted"/>
    <Modal v-if="selected" grey-header expandable wide :title="'Поступление № '+selected.id+' от '+fmt(selected.receivedOn)"
      :subtitle="'Провёл '+selected.actor+' · '+timestamp(selected.postedAt)+' мск'" icon="lucide:package-check" @close="selected=undefined">
      <div class="facts">
        <div><small>Документ</small>{{ selected.documentNo||'Без номера' }}</div>
        <div><small>Поставщик</small>{{ selected.supplier||'—' }}</div>
        <div><small>Место хранения</small>{{ selected.location }}</div>
        <div><small>МОЛ</small>{{ selected.mol }}</div>
        <div><small>Фактический владелец</small>{{ selected.holder }}</div>
        <div><small>Территория и подразделения</small>{{ [selected.territory,selected.orgDepartment,selected.department].filter(Boolean).join(' · ')||'—' }}</div>
      </div>
      <div class="listing">
        <table><thead><tr><th>Номенклатура</th><th>Код или партия</th><th>Заводской / инв. №</th><th>Принято</th><th>Цена за ед., ₽</th><th>Остаток партии</th></tr></thead>
          <tbody><tr v-for="l in selected.lines" :key="l.id">
            <td>{{ l.itemName }}</td>
            <td><button type="button" v-if="l.assetId" class="jump" @click="open(l.assetId)">{{ l.equipmentCode }}</button><span v-else>{{ l.lotNo }}</span></td>
            <td>{{ l.serialNumber||'—' }}<small>{{ l.inventoryNumber||'—' }}</small></td>
            <td>{{ number(l.quantity) }} {{ l.symbol }}</td><td>{{ number(l.unitCost) }}</td><td>{{ l.balance===null?'—':number(l.balance)+' '+l.symbol }}</td>
          </tr></tbody>
        </table>
      </div>
      <p v-if="selected.note" class="comment">{{ selected.note }}</p>
      <p v-if="cardError" role="alert" class="work-error">{{ cardError }}</p>
      <template #footer><span class="posted">Проведено</span><button type="button" @click="selected=undefined">Закрыть</button></template>
    </Modal>
    <RegistryWorkspace v-if="selected" card-only ref="registry"/>
  </section>
</template>
<style scoped>
.receipts{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;font-size:13px}
.bar{display:flex;align-items:center;gap:9px;flex-wrap:wrap}.bar>:first-child,.posted{margin-right:auto}
.bar button{display:inline-flex;align-items:center;gap:7px}
.filters,.facts{display:grid;gap:12px;align-items:end;padding:14px;background:color-mix(in srgb,var(--work-accent) 5%,var(--work-panel));border:1px solid var(--work-line);border-radius:9px}
.filters{grid-template-columns:minmax(230px,1fr) 195px 145px 145px auto}
.filters label{display:grid;gap:4px;min-width:0}.filters :deep(.trip-date-control){display:flex;position:relative;align-items:center;width:100%;min-width:0}
.filters :deep(.trip-date-text){width:100%;min-width:0;padding-right:34px}
.filters :deep(.trip-date-calendar){position:absolute;right:1px;inset-block:1px;width:32px;display:grid;place-items:center;overflow:hidden}
.filters :deep(.trip-date-calendar input[type=date]){position:absolute;inset:0;opacity:0;width:100%;height:100%;cursor:pointer;margin:0;padding:0}
.filters :deep(.trip-date-calendar:focus-within){outline:2px solid var(--work-accent);outline-offset:-2px}
.facts{grid-template-columns:repeat(3,minmax(0,1fr));align-items:start;margin-bottom:12px;overflow-wrap:anywhere}
.listing{overflow:auto;border:1px solid var(--work-line);border-radius:8px}
.listing table{width:100%;min-width:830px;border-collapse:collapse;background:var(--work-panel);font-size:13px}
.listing th,.listing td{padding:9px 12px;text-align:left;border-bottom:1px solid var(--work-line);max-width:270px;overflow-wrap:anywhere;vertical-align:top}
.listing th{background:var(--work-bg);white-space:nowrap}
.listing tr:hover{background:color-mix(in srgb,var(--work-accent) 5%,var(--work-panel))}
small{display:block;color:var(--work-muted);font-size:12px}
.listing .jump{border:none;background:transparent;padding:0;color:var(--work-accent);font-weight:600;text-align:left;overflow-wrap:anywhere}
.empty{text-align:center;border:1px dashed var(--work-line);padding:46px 18px;color:var(--work-muted);border-radius:10px}
.empty h3{color:var(--work-text);margin:10px 0 4px}.comment{white-space:pre-wrap;overflow-wrap:anywhere}
.posted,.success{font-weight:600;color:var(--work-text)}:global(.dark .posted),:global(.dark .receipts .success){color:#75dcb9}
@media(max-width:1100px){.filters{grid-template-columns:repeat(2,minmax(0,1fr))}.filters label:first-child{grid-column:1/-1}}
@media(max-width:640px){.facts{grid-template-columns:1fr}.bar button{font-size:12px}}
</style>
