<script setup lang="ts">
import {ref,computed,watch,onBeforeUnmount,shallowRef} from 'vue'
import Modal from '../work/Modal.vue'
import TripDateInput from '../diagnostic/trips/TripDateInput.vue'
import ReferencePicker from './ReferencePicker.vue'
import IssueDetails from './IssueDetails.vue'
import {issueSchema,type IssueInput,type AvailableAsset,type LotChoice,type IssuePreview} from '~~/shared/ointo-issues'
import {displayRegistryDate as fmt} from '~~/shared/ointo-registry'
import {moscowDay} from '~~/shared/ointo-metrology'

const emit=defineEmits<{close:[],posted:[id:number]}>()
function requestId(){
  if(typeof crypto.randomUUID==='function')return crypto.randomUUID()
  const bytes=crypto.getRandomValues(new Uint8Array(16))
  bytes[6]=(bytes[6]!&15)|64
  bytes[8]=(bytes[8]!&63)|128
  const s=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
  return [s.slice(0,8),s.slice(8,12),s.slice(12,16),s.slice(16,20),s.slice(20)].join('-')
}
const form=ref<HTMLFieldSetElement>()
function top(){
  const container=form.value?.closest('.work-modal-body')
  if(container)container.scrollTop=0
}
const requestKey=requestId()
const mode=ref<'LOAN'|'CONSUME'>('LOAN')
const loan=computed(()=>mode.value==='LOAN')
const recipient=ref<number|null>(null),due=ref(''),note=ref('')
const location=ref<number|null>(null),material=ref<number|null>(null),lot=ref<number|null>(null),amount=ref('')
const search=ref(''),chosen=ref<AvailableAsset[]>([]),rows=ref<AvailableAsset[]>([]),lots=ref<LotChoice[]>([])
const more=ref(false),page=ref(1),loading=ref(false),busy=ref(false),uncertain=ref(false)
const error=ref(''),lookupError=ref('')
const saved=shallowRef<{draft:IssueInput;preview:IssuePreview}>()
const headers={'x-oito-issue':'1'}
let generation=0,timer:ReturnType<typeof setTimeout>|undefined
function close(){
  if(busy.value)return
  if(uncertain.value){
    if(!window.confirm('Результат неизвестен. Перед повторным вводом проверьте журнал. Закрыть?'))return
  }else if((chosen.value.length||recipient.value||note.value||amount.value||material.value||due.value)
    &&!window.confirm('Закрыть без проведения? Данные формы будут потеряны.'))return
  emit('close')
}
function select(a:AvailableAsset){
  const i=chosen.value.findIndex(x=>x.id===a.id)
  if(i>=0)chosen.value.splice(i,1)
  else if(chosen.value.length<50)chosen.value.push(a)
  else error.value='В одном документе может быть до 50 основных позиций.'
}
function changeMode(next:'LOAN'|'CONSUME'){
  if(mode.value===next)return
  if((chosen.value.length||amount.value||material.value||due.value)&&!window.confirm('Смена вида выдачи очистит выбранные позиции и срок. Продолжить?'))return
  chosen.value=[];amount.value='';material.value=null;location.value=null;due.value='';search.value='';mode.value=next
}
function lookup(target=1){
  clearTimeout(timer)
  const g=++generation
  lookupError.value='';error.value='';lot.value=null;rows.value=[];lots.value=[];more.value=false
  loading.value=loan.value||!!(material.value&&location.value)
  if(!loading.value)return
  timer=setTimeout(async()=>{
    try{
      const query=loan.value?{mode:'LOAN',q:search.value,page:target}:{mode:'CONSUME',catalogItemId:material.value,locationId:location.value}
      const data=await $fetch<{rows?:AvailableAsset[];more?:boolean;lots?:LotChoice[]}>('/api/ointo/issues/options',{query,retry:0})
      if(g!==generation)return
      rows.value=data.rows||[];lots.value=data.lots||[];more.value=!!data.more;page.value=target
    }catch{if(g===generation)lookupError.value='Не удалось получить список. Проверьте доступ и повторите запрос.'}
    finally{if(g===generation)loading.value=false}
  },220)
}
watch([recipient,due,note,amount,lot,chosen],()=>{
  if(!saved.value&&!busy.value)error.value=''
},{deep:true})
watch([mode,search,material,location],()=>lookup(),{immediate:true,flush:'sync'})
onBeforeUnmount(()=>{++generation;clearTimeout(timer)})
async function check(){
  if(busy.value||saved.value)return
  const common={requestKey,recipientId:recipient.value,note:note.value}
  const parsed=issueSchema.safeParse(loan.value?
    {...common,mode:'LOAN',assetIds:chosen.value.map(a=>a.id),dueDate:due.value}:
    {...common,mode:'CONSUME',locationId:location.value,catalogItemId:material.value,lotId:lot.value,quantity:amount.value})
  if(!recipient.value){error.value='Выберите получателя.';return}
  if(loan.value&&!chosen.value.length){error.value='Добавьте оборудование.';return}
  if(!parsed.success||(loan.value&&due.value<moscowDay())){
    error.value=loan.value?'Укажите дату возврата не раньше сегодняшнего дня.':'Выберите место хранения, материал и положительное количество.'
    return
  }
  busy.value=true;error.value=''
  try{
    const preview=await $fetch<IssuePreview>('/api/ointo/issues/preview',{method:'POST',body:parsed.data,headers,retry:0})
    top()
    saved.value={draft:parsed.data,preview}
  }catch(e:any){error.value=e?.data?.message||'Не удалось проверить выдачу.'}
  finally{busy.value=false}
}
async function submit(){
  if(busy.value||!saved.value)return
  busy.value=true;error.value=''
  try{
    const body={draft:saved.value.draft,digest:saved.value.preview.digest}
    const result=await $fetch<{id:number}>('/api/ointo/issues',{method:'POST',body,headers,retry:0})
    emit('posted',result.id)
  }catch(e:any){
    const status=e?.response?.status
    if(!status||status>=500||status===408)uncertain.value=true
    if(uncertain.value)error.value='Подтверждения нет. Повторите этот же запрос или проверьте журнал.'
    else error.value=e?.data?.message||'Выдача не проведена. Проверьте данные.'
  }finally{busy.value=false}
}
</script>
<template>
<Modal :title="saved?'Проверка выдачи':'Новая выдача'" grey-header expandable wide full-height compact-height :content-height="760"
  :subtitle="saved?'Проверьте получателя и все позиции перед проведением':'Дата выдачи фиксируется при проведении по московскому времени'"
  :prevent-close="busy" icon="lucide:package-minus" @close="close">
  <fieldset ref="form" v-show="!saved" :disabled="busy" class="issue-form">
    <div class="types">
      <button type="button" :aria-pressed="loan" @click="changeMode('LOAN')">Оборудование с возвратом</button>
      <button type="button" :aria-pressed="!loan" @click="changeMode('CONSUME')">Расходные материалы</button>
    </div>
    <div class="intro">
      <ReferencePicker source="registry" kind="users" label="Получатель *" required v-model="recipient"/>
      <label v-if="loan">Срок возврата *<TripDateInput v-model="due" label="Срок возврата" :min="moscowDay()" required/></label>
      <ReferencePicker v-else source="registry" kind="locations" label="Место хранения *" required v-model="location"/>
      <label>Основание или примечание<textarea v-model="note" maxlength="1000" rows="2" placeholder="Например, номер заявки"/></label>
    </div>
    <template v-if="loan">
      <div class="line"><h3>Доступное оборудование</h3><span>Выбрано {{ chosen.length }} из 50</span></div>
      <div v-if="chosen.length" class="tags"><button type="button" v-for="a in chosen" :key="a.id" @click="select(a)" :aria-label="'Убрать '+a.code">{{ a.code }} ×</button></div>
      <input type="search" v-model="search" maxlength="200" aria-label="Поиск оборудования" placeholder="Наименование, код, заводской или инвентарный номер, владелец">
      <p class="work-muted">Компоненты выдаются вместе с комплексом. Полный состав появится при проверке.</p>
      <div v-if="rows.length" class="items">
        <table><thead><tr><th>Код</th><th>Наименование</th><th>Инв. / заводской №</th><th>Владелец</th><th>Место хранения</th><th></th></tr></thead>
        <tbody><tr v-for="r in rows" :key="r.id"><td>{{ r.code }}</td><td>{{ r.name }}</td><td>{{ r.inventory||'—' }}<small>{{ r.serial||'—' }}</small></td>
          <td>{{ r.holder }}</td><td>{{ r.location }}</td>
          <td><button type="button" @click="select(r)">{{ chosen.some(a=>a.id===r.id)?'Убрать':'Добавить' }}</button></td>
        </tr></tbody></table>
      </div>
      <p v-else-if="!loading&&!lookupError">Доступного оборудования не найдено.</p>
      <div class="pages" v-if="!loading&&(page>1||more)"><button :disabled="page===1" @click="lookup(page-1)">Назад</button> {{ page }} <button :disabled="!more" @click="lookup(page+1)">Далее</button></div>
    </template>
    <template v-else>
      <h3>Материал без возврата</h3>
      <div class="intro">
        <ReferencePicker source="registry" kind="materials" label="Материал *" required v-model="material"/>
        <label>Количество *<input v-model="amount" inputmode="decimal" maxlength="21" placeholder="0,00"/></label>
        <label>Отбор партии<select v-model="lot" :disabled="!lots.length"><option :value="null">FIFO · сначала ранние</option>
          <option v-for="l in lots" :key="l.id" :value="l.id">{{ l.number }} · {{ l.balance.replace('.',',') }} {{ l.unit }}</option></select></label>
      </div>
      <p v-if="!material||!location">Выберите место хранения и материал, чтобы увидеть доступные партии.</p>
      <p v-else-if="!lots.length&&!loading&&!lookupError">Здесь нет доступного остатка.</p>
      <div v-if="lots.length" class="items">
        <table><thead><tr><th>Поступление</th><th>Партия</th><th>Остаток</th></tr></thead>
        <tbody><tr v-for="l in lots" :key="l.id"><td>{{ fmt(l.day) }}</td><td>{{ l.number }}</td><td>{{ l.balance.replace('.',',') }} {{ l.unit }}</td></tr></tbody></table>
      </div>
    </template>
    <p v-if="loading">Загрузка…</p>
    <p v-if="lookupError" role="alert">{{ lookupError }} <button @click="lookup()">Повторить</button></p>
  </fieldset>
  <IssueDetails v-if="saved" :doc="saved.preview" :manual="saved.draft.mode==='CONSUME'&&saved.draft.lotId!==null" :note="saved.draft.note" review/>
  <template #footer>
    <div class="actions">
      <span v-if="error" role="alert" class="work-error">{{ error }}</span>
      <span v-else-if="saved">{{ loan?'Экземпляров с учётом состава — '+saved.preview.assets.length:'Партий к списанию — '+saved.preview.lots.length }}</span>
      <span v-else>{{ loan?'МОЛ сохраняется':'Материал выдаётся без возврата' }}</span>
      <button v-if="saved&&!uncertain" :disabled="busy" @click="top();saved=undefined;error=''">Вернуться к правке</button>
      <button v-else :disabled="busy" @click="close">{{ uncertain?'Закрыть':'Отменить' }}</button>
      <button v-if="saved" class="work-primary" :disabled="busy" @click="submit">{{ busy?'Проведение…':uncertain?'Повторить запрос':'Провести выдачу' }}</button>
      <button v-else class="work-primary" :disabled="busy||loading||(!loan&&!lots.length)" @click="check">{{ busy?'Проверка…':'Проверить' }}</button>
    </div>
  </template>
</Modal>
</template>
<style scoped>
.issue-form{padding:0;margin:0;min-width:0;border:0}.types,.actions,.pages,.line,.tags{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.types{margin-bottom:14px}.types button[aria-pressed=true],.tags button{background:color-mix(in srgb,var(--work-accent) 10%,var(--work-panel));color:var(--work-accent);border-color:var(--work-accent)}
.intro{display:grid;grid-template-columns:1.2fr 1fr 1.3fr;align-items:start;gap:15px;background:var(--work-bg);border-radius:8px;padding:15px;margin-bottom:14px}
.intro label,.intro :deep(label){display:grid;gap:5px;min-width:0}.intro textarea{min-height:68px}
.line{justify-content:space-between}.line h3{margin:5px 0 10px}.tags{margin-bottom:10px}.tags button{overflow-wrap:anywhere}
.actions{width:100%}.actions span{margin-right:auto;flex:1;min-width:160px}.pages{justify-content:end;padding:9px}
.items{overflow:auto}.items table{width:100%;min-width:620px;border-collapse:collapse}
.items th,.items td{text-align:left;padding:7px 9px;border-bottom:1px solid var(--work-line);overflow-wrap:anywhere;max-width:220px}
.items th{background:var(--work-bg)}small{display:block;color:var(--work-muted)}
@media(max-width:730px){.intro{grid-template-columns:1fr}}
.issue-form :deep(.trip-date-control){display:flex;position:relative;align-items:center;width:100%;min-width:0}
.issue-form :deep(.trip-date-text){width:100%;min-width:0;padding-right:34px}
.issue-form :deep(.trip-date-calendar){position:absolute;right:1px;inset-block:1px;width:32px;display:grid;place-items:center;overflow:hidden}
.issue-form :deep(.trip-date-calendar input[type=date]){position:absolute;inset:0;opacity:0;width:100%;height:100%;cursor:pointer;margin:0;padding:0}
.issue-form :deep(.trip-date-calendar:focus-within){outline:2px solid var(--work-accent);outline-offset:-2px}
</style>
