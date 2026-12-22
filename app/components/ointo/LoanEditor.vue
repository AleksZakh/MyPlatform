<script setup lang="ts">
import {computed,ref,shallowRef,watch} from 'vue'
import Modal from '../work/Modal.vue'
import TripDateInput from '../diagnostic/trips/TripDateInput.vue'
import {displayRegistryDate as fmt} from '~~/shared/ointo-registry'
import type {IssueRow} from '~~/shared/ointo-issues'
import {addDays,extensionAllowed,actionSchema,type LoanDraft,type LoanPreview} from '~~/shared/ointo-returns'
import {moscowDay} from '~~/shared/ointo-metrology'

const props=defineProps<{doc:IssueRow;mode:'RETURN'|'EXTEND'}>()
const emit=defineEmits<{close:[],posted:[id:number]}>()
function requestId(){
  if(typeof crypto.randomUUID==='function')return crypto.randomUUID()
  const bytes=crypto.getRandomValues(new Uint8Array(16))
  bytes[6]=(bytes[6]!&15)|64
  bytes[8]=(bytes[8]!&63)|128
  const s=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
  return [s.slice(0,8),s.slice(8,12),s.slice(12,16),s.slice(16,20),s.slice(20)].join('-')
}
const requestKey=requestId()
const returning=props.mode==='RETURN'
const due=props.doc.dueDate!
const min=due<moscowDay()?moscowDay():addDays(due,1)
const available=props.doc.assets.filter(a=>a.onLoan)
const groups=available.filter(a=>a.id===a.rootId).map(a=>({...a,children:available.filter(b=>b.rootId===a.id&&b.id!==a.id)}))
const roots=ref<number[]>(groups.length===1?[groups[0]!.id]:[])
const selected=computed(()=>available.filter(a=>roots.value.includes(a.rootId)).length)
const reason=ref(''),next=ref(''),error=ref('')
const busy=ref(false),uncertain=ref(false)
const saved=shallowRef<{draft:LoanDraft;preview:LoanPreview}>()
watch([roots,next,reason],()=>{if(!busy.value&&!saved.value)error.value=''})
const headers={'x-oito-loan':'1'}
const message=(e:any)=>e?.data?.message||'Не удалось проверить операцию. Обновите журнал.'
function close(){
  if(busy.value)return
  if(uncertain.value&&!window.confirm('Ответ не получен. Перед повторным вводом проверьте историю выдачи. Закрыть окно?'))return
  emit('close')
}
async function check(){
  if(busy.value||saved.value)return
  if(returning&&!roots.value.length){error.value='Выберите оборудование для возврата.';return}
  if(!returning&&!extensionAllowed(due,next.value,moscowDay())){error.value='Новый срок должен быть позже действующего и не раньше сегодняшнего дня.';return}
  if(!returning&&!reason.value.trim()){error.value='Укажите причину продления.';return}
  const common={requestKey,issueId:props.doc.id,revision:props.doc.revision,reason:reason.value}
  const parsed=actionSchema.safeParse(returning?{...common,mode:'RETURN',roots:roots.value}:{...common,mode:'EXTEND',due:next.value})
  if(!parsed.success){error.value='Проверьте поля формы.';return}
  busy.value=true;error.value=''
  try{
    const preview=await $fetch<LoanPreview>('/api/ointo/issues/loan-preview',{method:'POST',headers,retry:0,body:parsed.data})
    saved.value={draft:parsed.data,preview}
  }catch(e:any){error.value=message(e)}
  finally{busy.value=false}
}
async function post(){
  if(!saved.value||busy.value)return
  busy.value=true;error.value=''
  try{
    const body={draft:saved.value.draft,digest:saved.value.preview.digest}
    const r=await $fetch<{id:number}>('/api/ointo/issues/loan',{method:'POST',headers,body,retry:0})
    emit('posted',r.id)
  }catch(e:any){
    const code=e?.response?.status
    if(!code||code===408||code>=500)uncertain.value=true
    error.value=uncertain.value?'Нет ответа. Повторите этот же запрос или проверьте историю.':message(e)
  }finally{busy.value=false}
}
</script>
<template>
<Modal grey-header expandable wide compact-height :content-height="650" :prevent-close="busy" @close="close"
  :title="saved?'Проверка операции':returning?'Возврат оборудования':'Продление срока возврата'"
  :subtitle="'Выдача № '+doc.id+' от '+fmt(doc.day)+' · '+doc.recipient" :icon="returning?'lucide:package-check':'lucide:calendar-clock'">
  <div class="facts">
    <span>Текущий срок <b>{{ fmt(due) }}</b></span>
    <span>На руках <b>{{ available.length }}</b></span>
    <span v-if="returning">К возврату <b>{{ selected }}</b></span>
    <span v-if="saved&&returning">Останется <b>{{ saved.preview.remaining }}</b></span>
    <span v-if="saved?.preview.due">Новый срок <b>{{ fmt(saved.preview.due) }}</b></span>
  </div>
  <fieldset v-if="!saved" :disabled="busy" class="issue-form">
    <template v-if="returning">
      <div class="toolbar">
        <strong>Что вернули</strong>
        <button type="button" @click="roots=groups.map(a=>a.id);error=''">Выбрать всё</button>
        <button type="button" @click="roots=[];error=''">Снять выбор</button>
      </div>
      <p class="work-muted">Комплект возвращается целиком. Количество включает вложенные компоненты.</p>
      <label v-for="a in groups" :key="a.id" class="pick">
        <input type="checkbox" :value="a.id" v-model="roots">
        <span><b>{{ a.code }}</b> · {{ a.name }}
          <small>Инв. № {{ a.inventory||'—' }} · Зав. № {{ a.serial||'—' }} · {{ a.location }}</small>
          <small v-for="child in a.children" :key="child.id">В комплекте · {{ child.code }} · {{ child.name }}</small>
        </span>
      </label>
    </template>
    <template v-else>
      <p>Новый срок действует для всех оставшихся позиций этой выдачи. Сроки уже возвращённых приборов сохраняются в истории.</p>
      <label class="day">Новый срок возврата *<TripDateInput v-model="next" label="Новый срок возврата" :min="min" required/></label>
    </template>
    <label class="note">{{ returning?'Примечание при приёмке':'Причина продления *' }}<textarea rows="3" maxlength="1000" v-model="reason"/></label>
  </fieldset>
  <template v-else>
    <p v-if="returning">После приёмки оборудование снова будет доступно для выдачи. МОЛ и место хранения сохранятся.</p>
    <p v-if="returning&&saved.preview.items.some(a=>a.inactive)" class="warn" role="alert">Прежний владелец недоступен. У отмеченных позиций поле владельца останется пустым.</p>
    <div class="scroll"><table><thead><tr><th>Код</th><th>Оборудование</th><th v-if="returning">Владелец после возврата</th></tr></thead>
      <tbody><tr v-for="a in saved.preview.items" :key="a.id">
        <td>{{ a.code }}</td><td>{{ a.name }}<small v-if="a.root!==a.id">Компонент комплекта</small></td>
        <td v-if="returning">{{ a.restore }}<small v-if="a.inactive">Учётная запись недоступна</small></td>
      </tr></tbody></table></div>
    <p v-if="reason" class="reason">{{ reason }}</p>
  </template>
  <template #footer>
    <div class="actions">
      <span v-if="error" role="alert" class="work-error">{{ error }}</span>
      <span v-else>{{ saved?'Проверьте данные перед подтверждением':'Изменения ещё не сохранены' }}</span>
      <button v-if="saved&&!uncertain" :disabled="busy" @click="saved=undefined;error=''">Вернуться к правке</button>
      <button v-else :disabled="busy" @click="close">{{ uncertain?'Закрыть':'Отменить' }}</button>
      <button v-if="saved" :disabled="busy" class="work-primary" @click="post">{{ busy?'Сохранение…':uncertain?'Повторить запрос':returning?'Подтвердить возврат':'Подтвердить продление' }}</button>
      <button v-else class="work-primary" :disabled="busy" @click="check">{{ busy?'Проверка…':'Проверить' }}</button>
    </div>
  </template>
</Modal>
</template>
<style scoped>
.issue-form{border:0;min-width:0;margin:0;padding:0}.toolbar,.facts,.actions{display:flex;align-items:center;flex-wrap:wrap;gap:9px}.facts{gap:18px;background:var(--work-bg);border-radius:8px;padding:13px;margin-bottom:14px}.facts b{margin-left:6px}.toolbar strong{margin-right:auto}
.actions{width:100%}.actions span{flex:1;min-width:145px}.issue-form label.pick{display:flex;flex-direction:row;align-items:flex-start;gap:12px;border-bottom:1px solid var(--work-line);padding:12px 5px;cursor:pointer;overflow-wrap:anywhere}
.pick input[type=checkbox]{width:16px;height:16px;flex:none;accent-color:var(--work-accent)}.pick:has(:checked){background:color-mix(in srgb,var(--work-accent) 7%,transparent)}
small{display:block;margin-top:3px;color:var(--work-muted)}.day,.note{display:grid;gap:6px;margin:16px 0}.day{max-width:225px}
.reason{white-space:pre-wrap;overflow-wrap:anywhere}.warn{padding:10px;border:1px solid #d29b45;border-radius:6px}
.scroll{overflow:auto}table{border-collapse:collapse;width:100%}th,td{text-align:left;vertical-align:top;border-bottom:1px solid var(--work-line);padding:10px;overflow-wrap:anywhere}th{background:var(--work-bg)}
.issue-form :deep(.trip-date-control){display:flex;position:relative;align-items:center;width:100%;min-width:0}
.issue-form :deep(.trip-date-text){width:100%;min-width:0;padding-right:34px}
.issue-form :deep(.trip-date-calendar){position:absolute;right:1px;inset-block:1px;width:32px;display:grid;place-items:center;overflow:hidden}
.issue-form :deep(.trip-date-calendar input[type=date]){position:absolute;inset:0;opacity:0;width:100%;height:100%;cursor:pointer;margin:0;padding:0}
.issue-form :deep(.trip-date-calendar:focus-within){outline:2px solid var(--work-accent);outline-offset:-2px}
</style>
