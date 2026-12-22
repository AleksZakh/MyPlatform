<script setup lang="ts">
import {computed,ref,useId,watch} from 'vue'
import Modal from '../work/Modal.vue'
import TripDateInput from '../diagnostic/trips/TripDateInput.vue'
import ReferencePicker from './ReferencePicker.vue'
import {moscowDay} from '~~/shared/ointo-metrology'
import {receiptSchema,problem} from '~~/shared/ointo-receipts'
const emit=defineEmits<{close:[],posted:[id:number]}>()
function requestId(){
  if(typeof crypto.randomUUID==='function')return crypto.randomUUID()
  const bytes=crypto.getRandomValues(new Uint8Array(16))
  bytes[6]=(bytes[6]!&15)|64
  bytes[8]=(bytes[8]!&63)|128
  const s=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
  return [s.slice(0,8),s.slice(8,12),s.slice(12,16),s.slice(16,20),s.slice(20)].join('-')
}
const key=requestId(),formId=useId()
let next=0
function line(mode:'SERIAL'|'QUANTITY'){
  return {key:++next,mode,catalogItemId:null as number|null,equipmentCode:'',serialNumber:'',
    accountingMode:'none',accountingId:null as number|null,inventoryNumber:'',initialCost:'',category:null as 'OS'|'TMC'|null,
    quantity:'',unitCost:'',lotNo:''}
}
const doc=ref({receivedOn:moscowDay(),documentNo:'',supplier:'',note:'',locationId:null as number|null,
  molId:null as number|null,holderId:null as number|null,departmentId:null as number|null,
  orgDepartmentId:null as number|null,territoryId:null as number|null,lines:[line('SERIAL')]})
const saving=ref(false),review=ref(false),error=ref(''),uncertain=ref(false),dirty=ref(false)
const serial=computed(()=>doc.value.lines.filter(l=>l.mode==='SERIAL').length)
watch(doc,()=>{dirty.value=true;error.value=''},{deep:true})
function switchMode(index:number,event:Event){
  const l=doc.value.lines[index]!
  if((l.catalogItemId||l.equipmentCode||l.serialNumber||l.inventoryNumber||l.accountingId||l.initialCost||l.quantity||l.unitCost||l.lotNo||l.category)
      &&!window.confirm('При смене способа учёта поля строки очистятся. Продолжить?')){
    (event.target as HTMLSelectElement).value=l.mode
    return
  }
  doc.value.lines[index]=line(l.mode==='SERIAL'?'QUANTITY':'SERIAL')
}
function close(){
  if(saving.value)return
  if(uncertain.value&&!window.confirm('Результат неизвестен. После закрытия проверьте журнал перед новым вводом. Закрыть окно?'))return
  if(!uncertain.value&&dirty.value&&!window.confirm('Закрыть без проведения? Введённые данные будут потеряны.'))return
  emit('close')
}
function payload(){
  const {lines,...header}=doc.value
  return {...header,requestKey:key,lines:lines.map(l=>{
    const {mode,catalogItemId,lotNo,quantity,unitCost,equipmentCode,serialNumber}=l
    if(mode==='QUANTITY')return {mode,catalogItemId,lotNo,quantity,unitCost}
    const accounting=l.accountingMode==='new'
      ? {mode:'new',inventoryNumber:l.inventoryNumber,initialCost:l.initialCost,category:l.category}
      :l.accountingMode==='existing'?{mode:'existing',id:l.accountingId}:{mode:'none'}
    return {mode,catalogItemId,equipmentCode,serialNumber,accounting}
  })}
}
async function submit(){
  if(saving.value)return
  const body=payload(),result=receiptSchema.safeParse(body)
  if(!result.success){error.value=problem(result.error);return}
  if(!review.value){review.value=true;error.value='';return}
  saving.value=true;error.value=''
  try{
    const r=await $fetch<{id:number}>('/api/ointo/receipts',{method:'POST',retry:0,body,headers:{'x-oito-receipt':'1'}})
    emit('posted',r.id)
  }catch(e:any){
    const code=e?.response?.status
    if(!code||code>=500||code===408)uncertain.value=true
    if(uncertain.value)error.value='Нет подтверждения. Повторите этот же запрос или проверьте журнал.'
    else{
      review.value=false
      error.value=code===403?'Недостаточно прав на поступление.':e?.data?.message||'Проверьте данные документа.'
    }
  }finally{saving.value=false}
}
</script>
<template>
<Modal grey-header expandable wide full-height compact-height :content-height="790" :prevent-close="saving"
  :title="review?'Проверка поступления':'Новое поступление'" icon="lucide:package-plus"
  :subtitle="review?'Сверьте данные. После проведения документ нельзя редактировать.':'Один документ на одно место хранения'" @close="close">
  <form class="receipt-form" :id="formId" @submit.prevent="submit">
    <fieldset :disabled="review||saving">
      <section class="paper">
        <h3>Основание</h3>
        <div class="grid">
          <label>Дата поступления *<TripDateInput v-model="doc.receivedOn" label="Дата поступления" required/></label>
          <label>№ документа<input v-model="doc.documentNo" maxlength="160" placeholder="УПД, накладная или акт"></label>
          <label class="two">Поставщик<input v-model="doc.supplier" maxlength="512" placeholder="Название организации"></label>
        </div>
      </section>
      <h3>Место хранения и ответственные</h3>
      <p v-if="!review&&!doc.locationId" class="work-muted">Если список пуст, добавьте место хранения и номенклатуру с нужным способом учёта в «Справочниках».</p>
      <div class="grid three">
        <ReferencePicker source="registry" kind="locations" label="Место хранения *" required v-model="doc.locationId"/>
        <ReferencePicker source="registry" kind="users" label="МОЛ" v-model="doc.molId"/>
        <ReferencePicker source="registry" kind="users" label="Фактический владелец" v-model="doc.holderId"/>
      </div>
      <details class="org">
        <summary>Территория и подразделение {{ doc.departmentId||doc.orgDepartmentId||doc.territoryId?'· заполнено':'' }}</summary>
        <div class="grid three">
          <ReferencePicker source="registry" kind="territories" label="Территория" v-model="doc.territoryId"/>
          <ReferencePicker source="registry" kind="orgDepartments" label="Подразделение ОИТО" v-model="doc.orgDepartmentId"/>
          <ReferencePicker source="registry" kind="departments" label="Подразделение Space" v-model="doc.departmentId"/>
        </div>
      </details>
      <h3>Позиции документа</h3>
      <article v-for="(l,i) in doc.lines" :key="l.key">
        <div class="linebar">
          <b>{{ i+1 }}.</b>
          <span v-if="review">{{ l.mode==='SERIAL'?'Оборудование':'Партия материала' }}</span>
          <select v-else :value="l.mode" aria-label="Способ учёта" @change="switchMode(i,$event)">
            <option value="SERIAL">Оборудование</option><option value="QUANTITY">Партия материала</option>
          </select>
          <button type="button" v-if="!review&&doc.lines.length>1" @click="doc.lines.splice(i,1)">Удалить строку</button>
        </div>
        <div class="grid">
          <ReferencePicker class="two" source="registry" :kind="l.mode==='SERIAL'?'catalog':'materials'" label="Номенклатура *" required v-model="l.catalogItemId"/>
          <template v-if="l.mode==='SERIAL'">
            <label>Код оборудования *<input v-model="l.equipmentCode" maxlength="255" required></label>
            <label>Заводской №<input v-model="l.serialNumber" maxlength="255"></label>
            <label>Бухгалтерский объект<select v-model="l.accountingMode">
              <option value="none">Без привязки</option><option value="new">Создать новый</option><option value="existing">Выбрать из реестра</option>
            </select></label>
            <ReferencePicker v-if="l.accountingMode==='existing'" class="two" source="registry" kind="accounting" label="Общий инвентарный № *" required v-model="l.accountingId"/>
            <template v-else-if="l.accountingMode==='new'">
              <label>Инвентарный № *<input v-model="l.inventoryNumber" maxlength="255" required></label>
              <label>Начальная стоимость, ₽<input v-model="l.initialCost" inputmode="decimal" maxlength="19"></label>
              <label>Категория<select v-model="l.category"><option :value="null">Не указана</option><option value="OS">ОС</option><option value="TMC">ТМЦ</option></select></label>
            </template>
          </template>
          <template v-else>
            <label>Количество *<input v-model="l.quantity" required inputmode="decimal" maxlength="21" placeholder="В единицах позиции"></label>
            <label>Цена за единицу, ₽<input v-model="l.unitCost" inputmode="decimal" maxlength="21"></label>
            <label class="two">Номер партии<input v-model="l.lotNo" maxlength="120" placeholder="Присвоится автоматически"></label>
          </template>
        </div>
      </article>
      <div v-if="!review" class="linebar">
        <button type="button" :disabled="doc.lines.length>=50" @click="doc.lines.push(line('SERIAL'))">+ Оборудование</button>
        <button type="button" :disabled="doc.lines.length>=50" @click="doc.lines.push(line('QUANTITY'))">+ Партия материала</button>
      </div>
      <label>Примечание<textarea v-model="doc.note" maxlength="2000" rows="2"/></label>
    </fieldset>
  </form>
  <template #footer>
    <div class="controls">
      <span v-if="error" class="work-error" role="alert">{{ error }}</span>
      <span v-else>Экземпляров — {{ serial }} · Партий — {{ doc.lines.length-serial }}</span>
      <button v-if="review&&!uncertain" type="button" :disabled="saving" @click="review=false">Вернуться к правке</button>
      <button v-else type="button" :disabled="saving" @click="close">{{ uncertain?'Закрыть':'Отменить' }}</button>
      <button type="submit" class="work-primary" :form="formId" :disabled="saving">{{ saving?'Проведение…':uncertain?'Повторить запрос':review?'Провести поступление':'Проверить' }}</button>
    </div>
  </template>
</Modal>
</template>
<style scoped>
.receipt-form fieldset{padding:0;margin:0;border:0;min-width:0}
.receipt-form label,.grid :deep(label){display:flex;flex-direction:column;align-items:stretch;gap:4px;min-width:0}
.receipt-form fieldset:disabled :is(input,select,textarea){opacity:1;color:var(--work-text)}
.receipt-form fieldset:disabled :deep(.ointo-ref label input){display:none}
.receipt-form :deep(.trip-date-control){display:flex;position:relative;align-items:center;width:100%;min-width:0}
.receipt-form :deep(.trip-date-text){width:100%;min-width:0;padding-right:34px}
.receipt-form :deep(.trip-date-calendar){position:absolute;right:1px;inset-block:1px;width:32px;display:grid;place-items:center;overflow:hidden}
.receipt-form :deep(.trip-date-calendar input[type=date]){position:absolute;inset:0;opacity:0;width:100%;height:100%;cursor:pointer;margin:0;padding:0}
.receipt-form :deep(.trip-date-calendar:focus-within){outline:2px solid var(--work-accent);outline-offset:-2px}
.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px 14px}
.grid.three{grid-template-columns:repeat(3,minmax(0,1fr))}
.two{grid-column:span 2}
.receipt-form .paper,article{padding:12px 14px;border-radius:8px;border:1px solid var(--work-line);margin-bottom:12px}
.paper{background:color-mix(in srgb,var(--work-accent) 7%,var(--work-panel))}
.receipt-form h3{margin:0 0 9px}.org{margin:8px 0 16px}.org summary{cursor:pointer;color:var(--work-accent);margin-bottom:8px}
.linebar,.controls{display:flex;gap:8px;align-items:center;flex-wrap:wrap;width:100%}
.linebar{margin-bottom:12px}.linebar select{width:auto}.linebar b{color:var(--work-accent)}
article .linebar button{margin-left:auto}.controls span{margin-right:auto;flex:1;min-width:160px}
.receipt-form textarea{margin-bottom:14px}
@media(max-width:820px){.grid,.grid.three{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:500px){.grid,.grid.three{grid-template-columns:1fr}.two{grid-column:auto}}
</style>
