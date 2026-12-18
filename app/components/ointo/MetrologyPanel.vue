<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import TripDateInput from '../diagnostic/trips/TripDateInput.vue'
import AssetAttachments from './AssetAttachments.vue'
import DueBadge from './DueBadge.vue'
import { displayRegistryDate as fmt } from '~~/shared/ointo-registry'
import { currentPeriod, periodDue, type MetroData, type MetroRecord, type Period, type MetroInput } from '~~/shared/ointo-metrology'
import { tripDay } from '~~/shared/utils/diagnostic-trips'
const props=defineProps<{focusSchedule?:number;assetId:number;canCreate:boolean;canUpdate:boolean;today:string}>()
const emit=defineEmits<{saved:[];editing:[boolean];saving:[boolean]}>()
const url='/api/ointo/registry/'+props.assetId+'/metrology'
const data=ref<MetroData>(),busy=ref(false),saving=ref(false),error=ref(''),notice=ref(''),stale=ref(false)
const panel=ref<HTMLElement>(),form=ref<HTMLFormElement>()
const editing=ref(false),period=ref<Period>(),original=ref<MetroRecord>()
const day=computed(()=>data.value?.today||props.today)
const periods=computed(()=>data.value?.periods||[])
const active=computed(()=>periods.value.filter(p=>currentPeriod(p,day.value)).sort((a,b)=>Number(b.id===props.focusSchedule)-Number(a.id===props.focusSchedule)))
const files=ref<InstanceType<typeof AssetAttachments>>()
const selectedFiles=ref<number[]>([])
const pdf=ref<File>()
function chooseFile(e:Event){
  pdf.value=(e.target as HTMLInputElement).files?.[0]
}
function viewFile(id:number){
  files.value?.focusFile(id)
  panel.value?.querySelector('.ointo-attachments')?.scrollIntoView({block:'start'})
}
const available=computed(()=>data.value?.types.filter(t=>!active.value.some(p=>p.typeId===t.id))||[])
const history=computed(()=>periods.value.flatMap(p=>p.records.map(r=>({p,r}))).sort((a,b)=>b.r.performedDate.localeCompare(a.r.performedDate)||b.r.id-a.r.id))
const newDraft=()=>({typeId:0,months:'',performedDate:'',nextDueDate:'',validUntil:'',referenceNumber:'',result:'',organization:'',note:'',correctionReason:''})
const draft=ref(newDraft())
const message=(e:any)=>e?.data?.data?.message||e?.data?.message||'Не удалось выполнить запрос. Обновите вкладку.'
let live=true
onBeforeUnmount(()=>{live=false})
function top(){nextTick(()=>{panel.value?.closest('.registry-form-scroll')?.scrollTo(0,0)})}
async function load(){
  if(busy.value||editing.value)return
  busy.value=true;error.value='';stale.value=false
  try{const response=await $fetch<MetroData>(url,{retry:0});if(live)data.value=response}
  catch(e){data.value=undefined;error.value=message(e)}
  finally{busy.value=false}
}
onMounted(load)
watch(()=>props.today,()=>{if(!editing.value)void load()})
function edit(p?:Period,r?:MetroRecord){
  if(saving.value||busy.value||editing.value)return
  selectedFiles.value=[...(r?.attachmentIds??[])];pdf.value=undefined
  period.value=p;original.value=r;notice.value='';error.value=''
  draft.value={...newDraft(),typeId:p?.typeId??available.value[0]?.id??0,months:String(p?.intervalMonths??''),
    performedDate:r?.performedDate??day.value,nextDueDate:r?.nextDueDate??'',validUntil:r?.validUntil??'',
    referenceNumber:r?.referenceNumber??'',result:r?.result??'',organization:r?.organization??'',note:r?.note??''}
  editing.value=true;emit('editing',true);top()
}
function cancel(){
  if(saving.value)return
  editing.value=false;emit('editing',false);error.value='';top()
  if(stale.value||day.value!==props.today)void load()
}
function submit(){form.value?.requestSubmit()}
defineExpose({submit,cancel})
function validation(msg:string){error.value=msg;top()}
async function save(){
  if(!editing.value||saving.value||stale.value)return
  const v=draft.value,p=period.value,r=original.value
  if(!v.typeId||(!p&&(!/^[1-9]\d*$/.test(v.months)||Number(v.months)>2147483647)))return validation('Выберите вид и укажите периодичность целым числом месяцев.')
  if(!tripDay(v.performedDate)||v.performedDate>props.today)return validation('Проверьте дату проведения. Будущая дата недопустима.')
  if(p&&!currentPeriod(p,v.performedDate))return validation('Дата проведения вне периода графика. Начало периода '+fmt(p.effectiveFrom)+'.')
  if(v.nextDueDate&&(!tripDay(v.nextDueDate)||v.nextDueDate<=v.performedDate))return validation('Следующий срок должен быть позже даты проведения.')
  if(v.validUntil&&(!tripDay(v.validUntil)||v.validUntil<v.performedDate))return validation('Проверьте срок действия документа.')
  if(r&&!v.correctionReason.trim())return validation('Укажите причину исправления.')
  const body:MetroInput={scheduleId:p?.id??null,version:p?.version??null,typeId:v.typeId,intervalMonths:p?p.intervalMonths:Number(v.months),
    performedDate:v.performedDate,nextDueDate:v.nextDueDate||null,validUntil:v.validUntil||null,organization:v.organization||null,
    referenceNumber:v.referenceNumber||null,note:v.note||null,result:v.result||null,supersedesId:r?.id??null,correctionReason:v.correctionReason||null}
  if(pdf.value&&(!/\.pdf$/i.test(pdf.value.name)||pdf.value.size>10*1024*1024||pdf.value.size===0))return validation('Выберите PDF до 10 МБ.')
  const payload={record:body,certificates:[...selectedFiles.value]}
  const multipart=pdf.value?new FormData():undefined
  if(multipart&&pdf.value){multipart.append('payload',JSON.stringify(payload));multipart.append('certificate',pdf.value)}
  saving.value=true;emit('saving',true);error.value=''
  try{
    await $fetch(url,{method:'POST',body:multipart??payload,headers:multipart?{'x-oito-document':'1'}:undefined,retry:0})
    if(!live)return
    notice.value=r?'Исправление сохранено. Исходная запись доступна в истории.':'Запись обслуживания сохранена.'
    editing.value=false;emit('editing',false);emit('saved');top();await load()
  }catch(e:any){
    stale.value=e?.response?.status===409
    validation((e?.response?.status===413?'Превышен допустимый размер файла на сервере.':message(e))+(stale.value?' Нажмите «Отменить», чтобы обновить данные.':''))
  }finally{saving.value=false;emit('saving',false)}
}
</script>
<template>
  <section ref="panel" class="metro" aria-label="Метрологическое обслуживание">
    <p v-if="notice" role="status" class="metro-notice">{{ notice }}</p>
    <p v-if="error" role="alert" class="work-error">{{ error }}</p>
    <form v-if="editing" ref="form" class="work-form metro-editor" @submit.prevent="save">
      <h3>{{ original?'Исправление записи':period?'Новое обслуживание':'Новый график и первая запись' }}</h3>
      <p v-if="original" class="work-muted">Сохранится новая версия. Предыдущая останется в истории.</p>
      <p v-else-if="!period" class="work-muted">График начнётся с даты первого обслуживания.</p>
      <fieldset :disabled="saving || stale">
        <label>Вид обслуживания
          <input v-if="period" :value="period.name" disabled>
          <select v-else v-model="draft.typeId" required><option v-for="t in available" :key="t.id" :value="t.id">{{ t.name }}</option></select>
        </label>
        <label>Периодичность, мес.<input v-model="draft.months" type="number" min="1" step="1" :disabled="!!period" :required="!period" placeholder="Не указана"></label>
        <label>Дата проведения<TripDateInput v-model="draft.performedDate" required label="Дата проведения" /></label>
        <label>Следующий срок<TripDateInput v-model="draft.nextDueDate" label="Следующий срок" /></label>
        <label>Номер свидетельства или аттестата<input v-model="draft.referenceNumber" maxlength="512"></label>
        <label>Документ действует до<TripDateInput v-model="draft.validUntil" label="Документ действует до" /></label>
        <label>Организация<input v-model="draft.organization" maxlength="512"></label>
        <label>Результат<input v-model="draft.result" maxlength="512"></label>
        <label class="full">Примечание<textarea v-model="draft.note" rows="3" maxlength="10000"/></label>
        <label v-if="original" class="full">Причина исправления<textarea v-model="draft.correctionReason" rows="2" required maxlength="1000"/></label>
        <div v-if="data?.certificates?.length" class="full">
          <h3>Свидетельства этого прибора</h3>
          <div class="metro-files"><label v-for="doc in data.certificates" :key="doc.id">
            <input v-model="selectedFiles" type="checkbox" :value="doc.id"/> {{ doc.originalName }} · № {{ doc.id }}
          </label></div>
        </div>
        <label class="full">Новое свидетельство (PDF до 10 МБ)<input type="file" accept=".pdf,application/pdf" @change="chooseFile"></label>
        <small v-if="pdf" class="work-muted full">Файл будет сохранён без антивирусной проверки. Доступ определяется настройками хранилища ОИТО.</small>
      </fieldset>
      <small class="work-muted">Если следующий срок неизвестен, оставьте поле пустым. Система не рассчитывает его автоматически.</small>
    </form>
    <template v-else>
      <div class="metro-bar">
        <h3>График обслуживания</h3>
        <button v-if="canCreate && available.length" type="button" :disabled="busy" @click="edit()"><Icon name="lucide:plus" aria-hidden="true" /> Новый график</button>
        <button type="button" title="Обновить график и историю" aria-label="Обновить график и историю" :disabled="busy" @click="load"><Icon name="lucide:refresh-cw" /></button>
      </div>
      <p v-if="busy" role="status" class="work-muted">Загрузка графиков…</p>
      <template v-else-if="data">
        <p v-if="!active.length" class="work-muted">Действующих графиков нет. Сведения о необходимости обслуживания не указаны.</p>
        <article v-for="p in active" :key="p.id" class="metro-period" :class="{focused:p.id===focusSchedule}">
          <div><small>Вид обслуживания</small><strong>{{ p.name }}</strong></div>
          <div><small>Периодичность</small><strong>{{ p.intervalMonths?p.intervalMonths+' мес.':'Не указана' }}</strong></div>
          <div><small>Последнее проведение</small><strong>{{ fmt(p.records.find(r=>!r.correctedById)?.performedDate) }}</strong></div>
          <div><small>Следующий срок</small><DueBadge :value="periodDue(p)" :day="day" /></div>
          <button v-if="canCreate&&!p.isSuspended&&data.types.some(t=>t.id===p.typeId)" type="button" class="work-primary" @click="edit(p)"><Icon name="lucide:plus" aria-hidden="true" /> Добавить запись</button>
          <p v-if="p.isSuspended" class="full">{{ p.suspensionReason }}</p>
        </article>
        <div class="metro-bar"><h3>История обслуживания <span class="work-muted">· {{ history.length }}</span></h3></div>
        <p v-if="!history.length" class="work-muted">Записей об обслуживании пока нет.</p>
        <div v-else class="metro-history">
          <div class="metro-row metro-head" aria-hidden="true"><span>Проведено</span><span>Вид</span><span>Номер документа</span><span>Следующий срок</span><span>Результат</span><span/></div>
          <details v-for="{p,r} in history" :key="r.id" :class="{replaced:!!r.correctedById}">
            <summary class="metro-row">
              <span><Icon name="lucide:chevron-right" aria-hidden="true"/> {{ fmt(r.performedDate) }}</span>
              <span>{{ p.name }} <small v-if="r.correctedById">Заменена</small><small v-else-if="r.supersedesId">Исправлена</small></span>
              <span>{{ r.referenceNumber||'—' }}</span><span>{{ fmt(r.nextDueDate) }}</span><span>{{ r.result||'Не указан' }}</span>
              <button v-if="canUpdate&&!r.correctedById&&!p.isSuspended" type="button" @click.prevent.stop="edit(p,r)">Исправить</button>
            </summary>
            <div class="metro-details">
              <div><small>Организация</small>{{ r.organization||'—' }}</div>
              <div><small>Документ действует до</small>{{ fmt(r.validUntil) }}</div>
              <div><small>Внесено</small>{{ r.author }} · {{ fmt(new Date(r.createdAt).toLocaleDateString('sv-SE',{timeZone:'Europe/Moscow'})) }}</div>
              <div><small>Запись № {{ r.id }}</small>{{ r.supersedesId?'Вместо № '+r.supersedesId:r.imported?'Перенесена из реестра':'Внесена вручную' }}{{ r.correctedById?' · заменена № '+r.correctedById:'' }}</div>
              <div v-if="r.attachmentIds?.length" class="full"><small>Свидетельства записи</small>
                <button type="button" class="linked-file" v-for="id in r.attachmentIds" :key="id" @click="viewFile(id)"><Icon name="lucide:paperclip"/>{{ data.certificates?.find(f=>f.id===id)?.originalName||'Документ' }} · № {{ id }}</button>
              </div>
              <div v-if="r.note" class="full"><small>Примечание</small>{{ r.note }}</div>
              <div v-if="r.correctionReason" class="full"><small>Причина исправления</small>{{ r.correctionReason }}</div>
            </div>
          </details>
        </div>
      </template>
      <AssetAttachments ref="files" :asset-id="assetId" kind="CERTIFICATE"/>
    </template>
  </section>
</template>
<style scoped>
.metro{container-type:inline-size;display:grid;grid-template-columns:minmax(0,1fr);gap:11px;min-width:0;font-size:13px}
.metro .metro-bar,.metro button{display:flex;align-items:center;gap:6px}
.metro .metro-bar{flex-wrap:wrap}.metro-bar h3{margin-right:auto}
.metro h3{font-size:14px}.metro button{font-size:12px;padding:6px 10px;justify-content:center;white-space:nowrap}
.metro-period,.metro-details,.metro-editor{background:var(--space-window-hover,var(--work-bg));border:1px solid var(--space-window-line,var(--work-line));padding:13px 15px;border-radius:5px}
.metro-period,.metro-details{display:grid;align-items:center;gap:12px;grid-template-columns:1fr 1fr 1.1fr 1.9fr auto}
.metro-period>div,.metro-row>span{min-width:0;overflow-wrap:anywhere}
.metro-period small,.metro-details small{display:block;color:var(--work-muted);font-size:12px;margin-bottom:3px}
.metro-period strong{font-weight:600}.metro-history{border:1px solid var(--work-line);border-radius:5px}
.metro-row{display:grid;grid-template-columns:1fr 1.1fr 1.7fr 1.2fr 1.1fr 96px;align-items:center;padding:7px 10px;gap:8px;overflow-wrap:anywhere}
.metro-row>*{min-width:0}.metro-head,.metro-details{background:var(--space-window-panel,var(--work-bg));font-size:12px}
.metro-row:first-child{cursor:pointer}.metro-row::-webkit-details-marker{display:none}
.metro details{border-top:1px solid var(--work-line)}
.metro summary:hover,.metro details[open] summary{background:var(--space-window-hover,var(--work-bg))}
.metro details[open] summary .iconify{transform:rotate(90deg)}
.metro summary small{display:block;font-weight:600}
.metro .replaced summary{color:var(--work-muted)}
.metro-details{grid-template-columns:repeat(4,minmax(0,1fr));border:0;border-radius:0;align-items:start;overflow-wrap:anywhere;white-space:pre-wrap}
.metro .metro-editor fieldset{display:grid;min-width:0;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.metro-editor label{min-width:0}
.metro-editor textarea{resize:vertical;max-width:100%}
.metro .full{grid-column:1/-1}
.metro-notice{border-left:3px solid #21805a;padding:7px 10px;background:var(--work-bg)}
.metro :deep(.ointo-attachments){margin-top:4px;padding-top:12px;border-top:1px solid var(--work-line)}
@container(max-width:830px){
 .metro-period,.metro-details,.metro-row{grid-template-columns:repeat(2,minmax(0,1fr))}
 .metro-head{display:none}.metro-row span:nth-child(3):before{content:'№ '}.metro-row span:nth-child(4):before{content:'Следующий срок ';color:var(--work-muted)}
}
@container(max-width:490px){
 .metro-period,.metro-details,.metro .metro-editor fieldset{grid-template-columns:minmax(0,1fr)}
 .metro-period,.metro-details,.metro-editor{padding:10px}
}
.metro-files{max-height:152px;overflow:auto;margin-top:7px}
.metro-editor .metro-files label{display:flex;flex-direction:row;align-items:center;gap:8px;overflow-wrap:anywhere;padding:5px 0}
.metro-editor .metro-files input{width:16px;height:16px;flex:none}
.metro .linked-file{white-space:normal;overflow-wrap:anywhere;text-align:left}
.metro-period.focused{border-left:3px solid var(--work-accent)}
</style>
