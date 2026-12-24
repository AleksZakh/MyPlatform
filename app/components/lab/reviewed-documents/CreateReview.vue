<script setup lang="ts">
import {useReviewFeedback} from './reviewFeedback'
import {reviewToday,withoutMixture} from '~~/shared/lab-reviewed-documents/create'
const {notify,errors}=useReviewFeedback()
import { shortName, emptySupplierNames } from '~~/shared/lab-reviewed-documents/registry';

import { useReviewContract } from '~/composables/useReviewContract';
import ReviewDialogHead from './ReviewDialogHead.vue';
import ConcreteEditor from './ConcreteEditor.vue';
import {isConcrete,parseConcrete,typedKind,type ConcreteKind} from '~~/shared/lab-reviewed-documents/concrete';
import ReviewLookup from './ReviewLookup.vue';
import AttachmentDraft from './AttachmentDraft.vue';
import type {ReviewLink} from '~~/shared/lab-reviewed-documents/attachments';
const attachmentFiles=ref<File[]>([]),attachmentLinks=ref<ReviewLink[]>([]);
import { REVIEWED_DOCUMENT_STATUSES } from '~~/shared/lab-reviewed-documents/catalog';
import { parseReviewCreate, collectReviewFieldErrors, type ReviewOption, type ReviewField, type ReviewFieldErrors } from '~~/shared/lab-reviewed-documents/create';
import { normalizeReviewDate } from '~~/shared/lab-reviewed-documents/date';
import type {ReviewEditSnapshot} from '~~/shared/lab-reviewed-documents/edit';
const additionalObject=ref<ReviewOption|null>(null);
const props=defineProps<{editId?:number;repeatId?:number;initialObject?:ReviewOption}>();
const { expanded } = useRecordWindow();
const title=computed(()=>props.editId?`Редактирование записи РРД № ${props.editId}`:props.repeatId?`Повторное рассмотрение записи № ${props.repeatId}`:'Создание записи РРД');
const version=ref<number|null>(null),originalMixture=ref<string|null>(null);
const emit=defineEmits<{close:[];saved:[{id:number;sequenceNumber:number;code:string}]}>();
const tab=ref<'main'|'materials'|'files'>('main'),busy=ref(false),loading=ref(true),error=ref(''),ready=ref(false),reviewers=ref<ReviewOption[]>([]),reviewerIds=ref<number[]>([]),year=ref(new Date().getFullYear());
const { object, contract, basis, letter, contractState, checkingContract, contractFilterId,
  selectObject, chooseBasis, chooseContract, findContract } = useReviewContract(
  !props.editId && !props.repeatId,
  (objectId, signal) => $fetch<{rows:ReviewOption[];hasNext:boolean}>('/api/lab/reviewed-documents/options', {
    query: {kind:'contracts', objectId, page:1}, signal, timeout:10000, retry:0
  })
);
const supplier=ref<ReviewOption|null>(null),contractor=ref<ReviewOption|null>(null),layer=ref<ReviewOption|null>(null),type=ref<ReviewOption|null>(null);
const incomingDate=ref(''),incomingNumber=ref(''),layerMode=ref<'none'|'dictionary'|'text'>('none'),layerText=ref(''),mixture=ref(''),composition=ref(''),status=ref<''|'RECOMMENDED'|'NOT_RECOMMENDED'>(''),note=ref('');
let rowKey=0;const newLine=()=>({key:++rowKey,material:null as ReviewOption|null,manufacturer:null as ReviewOption|null});const lines=ref([newLine()]);
const message=(e:any)=>e?.data?.data?.message||e?.data?.message||e?.message||'Операция не выполнена.';
async function init(){loading.value=true;ready.value=false;error.value='';try{if(props.editId||props.repeatId){const r=await $fetch<{snapshot:ReviewEditSnapshot;reviewers?:ReviewOption[];year:number}>(`/api/lab/reviewed-documents/records/${props.editId||props.repeatId}/${props.editId?'edit':'repeat'}`,{retry:0});const s=r.snapshot,i=s.input;historicalName.value=props.editId?s.historicalName||'':'';version.value=s.version;year.value=r.year;reviewers.value=props.editId?(r.reviewers??[]):[];reviewerIds.value=props.editId?[...i.reviewerIds]:[];object.value=s.object;additionalObject.value=s.additionalObject??null;contract.value=s.contract;contractor.value=s.contractor;setSupplier(s.supplier);layer.value=s.layer;type.value=s.type;basis.value=i.contractId?'contract':i.guaranteeLetterNumber?'letter':'none';letter.value=i.guaranteeLetterNumber||'';incomingDate.value=i.incomingDate;incomingNumber.value=i.incomingNumber;layerMode.value=i.constructionLayerId?'dictionary':i.constructionLayerText?'text':'none';layerText.value=i.constructionLayerText||'';mixture.value=i.mixtureDescription||'';originalMixture.value=i.mixtureDescription;mixtureKind.value=typedKind(mixture.value)||(s.type?.code==='БСМ'?'БСМ':'БСТ');composition.value=i.compositionNumber||'';status.value=i.status;note.value=i.note||'';lines.value=s.lines.length?s.lines.map(m=>({...m,key:++rowKey})):[newLine()];if(props.repeatId){version.value=null;incomingDate.value='';incomingNumber.value='';status.value='';note.value='';}ready.value=true;return;}const r=await $fetch<{year:number}>('/api/lab/reviewed-documents/form',{retry:0});year.value=r.year;ready.value=true;if(props.initialObject)void selectObject(props.initialObject);}catch(e){error.value=message(e);}finally{loading.value=false;}}
const today=ref(reviewToday())
let midnightTimer:ReturnType<typeof setInterval>
function syncDate(){
  today.value=reviewToday()
  year.value=Number(today.value.slice(0,4))
}
onMounted(()=>{void init();midnightTimer=setInterval(syncDate,30000)})
onBeforeUnmount(()=>clearInterval(midnightTimer))
watch(tab,t=>notify(sectionTabs.find(x=>x.id===t)?.name||'РРД','','info'))
watch(status,v=>{if(v&&ready.value)notify('Результат рассмотрения',v==='RECOMMENDED'?'Рекомендовано':'Не рекомендовано','info')},{flush:'sync'})
watch(expanded,v=>notify(v?'Форма развёрнута':'Обычный размер формы','','info'))
errors(()=>error.value)
watch(contractState,state=>{
  if(state==='single')notify('Договор выбран автоматически',contract.value?.name,'info')
  if(state==='multiple')notify('У объекта несколько договоров','Выберите договор из списка.','info')
  if(state==='error')notify('Не удалось проверить договоры','Выберите договор вручную.','warning')
})
function changeLayer(v:ReviewOption|null){
  layer.value=v?.id?v:null
  layerText.value=v&&!v.id?v.name:''
  layerMode.value=layer.value?'dictionary':layerText.value?'text':'none'
}
const selectedLayer=computed(()=>layer.value||(layerText.value?{id:0,name:layerText.value}:null))
function changeMaterial(line:ReturnType<typeof newLine>,v:ReviewOption|null){
  if(line.material?.id!==v?.id){
    if(line.manufacturer)notify('Производитель сброшен','Укажите производителя для нового материала.','info')
    line.manufacturer=null
  }
  line.material=v
}
function changeCode(next:ReviewOption|null){
  if(next?.id!==type.value?.id){
    mixture.value=''
    additionalObject.value=null
    mixtureKind.value=next?.code==='БСМ'?'БСМ':'БСТ'
  }
  type.value=next
}

// A missing supplier follows the contractor until another supplier is chosen.
const effectiveSupplier=computed(()=>supplier.value || contractor.value);
function setSupplier(v:ReviewOption|null){
  supplier.value=v && v.id!==contractor.value?.id && !emptySupplierNames.includes(v.name.trim()) ? v : null;
}
watch(contractor,v=>{if(v && v.id===supplier.value?.id)supplier.value=null;});
function changeObject(v:ReviewOption|null){
  if(object.value && object.value.id!==v?.id){supplier.value=null;contractor.value=null;}
  void selectObject(v);
}
function openCalendar(event:MouseEvent){
  const el=event.currentTarget as HTMLInputElement;
  if(typeof el.showPicker==='function'){
    try{el.showPicker();event.preventDefault()}catch{/* Native date control remains available. */}
  }
}
function normalizeDate(){const d=normalizeReviewDate(incomingDate.value,year.value);if(d)incomingDate.value=d.display;}
const mixtureKind=ref<ConcreteKind>('БСТ');
const concreteMode=computed(()=>isConcrete(type.value?.code));
const sameMixture=computed(()=>!!props.editId&&mixture.value.trim()===(originalMixture.value||'').trim());
const parsedMixture=computed(()=>parseConcrete(mixture.value,mixtureKind.value));
const mixtureBlocked=computed(()=>concreteMode.value&&!sameMixture.value&&!!parsedMixture.value.error);
function submittedMixture(){
  if(!type.value||withoutMixture(type.value.code))return null;
  if(!concreteMode.value||sameMixture.value)return mixture.value;
  return parsedMixture.value.canonical||mixture.value;
}
watch(()=>type.value?.code,code=>{
  if(!props.editId&&!props.repeatId&&isConcrete(code))mixtureKind.value=typedKind(mixture.value)||(code==='БСМ'?'БСМ':'БСТ');
});
async function showMixture(){
  tab.value='main';await nextTick();
  const el=modalBody.value?.querySelector<HTMLInputElement>('[data-rrd-field="mixtureDescription"] input');
  el?.scrollIntoView({block:'center'});el?.focus({preventScroll:true});
}

const sectionTabs=[
  {id:'main',name:'Основные сведения',icon:'lucide:clipboard-list'},
  {id:'materials',name:'Материалы и производители',icon:'lucide:layers'},
  {id:'files',name:'Документы',icon:'lucide:paperclip'}
] as const;
function cancel(){if(!busy.value&&window.confirm('Закрыть карточку без сохранения?')){emit('close');notify('Форма закрыта без сохранения','','info')}}
const formBody=()=>({objectId:object.value?.id,additionalObjectId:type.value?.code==='ТР'?additionalObject.value?.id??null:null,contractId:basis.value==='contract'?contract.value?.id:null,guaranteeLetterNumber:basis.value==='letter'?letter.value:null,incomingDate:incomingDate.value,incomingNumber:incomingNumber.value,supplierId:effectiveSupplier.value?.id??null,contractorId:contractor.value?.id,constructionLayerId:layerMode.value==='dictionary'?layer.value?.id:null,constructionLayerText:layerMode.value==='text'?layerText.value:null,mixtureDescription:submittedMixture(),documentTypeId:type.value?.id,compositionNumber:composition.value,status:status.value,note:note.value,...(props.editId?{reviewerIds:reviewerIds.value}:{}),materials:lines.value.map(x=>({materialId:x.material?.id??null,manufacturerId:x.manufacturer?.id??null}))});
const historicalName=ref('')
const reviewerSearch=ref('')
const visibleReviewers=computed(()=>{
  const q=reviewerSearch.value.trim().toLocaleLowerCase('ru')
  return q?reviewers.value.filter(r=>[r.name,shortName(r.name)].some(n=>n.toLocaleLowerCase('ru').includes(q))):reviewers.value
})
const attempted=ref(false),serverIssues=ref<ReviewFieldErrors>({}),modalBody=ref<HTMLElement|null>(null);
const contextForValidation=()=>({today:today.value,autoReviewer:!props.editId||!!historicalName.value,basis:basis.value,layerMode:layerMode.value,documentCode:type.value?.code,allowUnchangedMixture:sameMixture.value});
const clientIssues=computed(()=>collectReviewFieldErrors(formBody(),year.value,contextForValidation()));
const issues=computed<ReviewFieldErrors>(()=>attempted.value?{...serverIssues.value,...clientIssues.value}:{});
const issueCount=computed(()=>Object.keys(issues.value).length);
const fieldAttrs=(field:ReviewField)=>({'data-rrd-field':field,class:{'rrd-invalid':!!issues.value[field]}});
const fieldMessage=(field:ReviewField)=>issues.value[field]||'';
// Keep server issues until the corresponding field (or one of its dependencies) changes.
const issueValues=computed(()=>{const body=formBody();return {...body,contractId:[body.contractId,body.objectId,basis.value],objectId:[body.objectId,body.contractId],guaranteeLetterNumber:[body.guaranteeLetterNumber,basis.value],constructionLayerId:[body.constructionLayerId,layerMode.value],constructionLayerText:[body.constructionLayerText,layerMode.value],mixtureDescription:[body.mixtureDescription,body.documentTypeId],reviewerIds:body.reviewerIds?.slice(),materials:[body.materials,body.documentTypeId,body.supplierId,body.status],attachments:[attachmentFiles.value.map(f=>[f.name,f.size,f.lastModified]),attachmentLinks.value.map(l=>[l.url,l.label])]};});
watch(()=>JSON.stringify(issueValues.value),(current,previous)=>{if(!Object.keys(serverIssues.value).length)return;const now=JSON.parse(current),before=JSON.parse(previous);const remaining={...serverIssues.value};for(const key of Object.keys(remaining) as ReviewField[])if(JSON.stringify(now[key])!==JSON.stringify(before[key]))delete remaining[key];serverIssues.value=remaining;if(!Object.keys(remaining).length)error.value='';});
function issueTab(field:string):'main'|'materials'|'files'{return field==='materials'?'materials':field==='attachments'?'files':'main';}
const tabHasError=(t:string)=>Object.keys(issues.value).some(k=>issueTab(k)===t);
async function focusIssue(){
  const keys=Object.keys(issues.value);if(!keys.length)return;
  notify('Запись не сохранена',Object.values(issues.value)[0],'warning')
  const firstTab=keys.some(k=>issueTab(k)==='main')?'main':keys.some(k=>issueTab(k)==='materials')?'materials':'files';
  tab.value=firstTab;await nextTick();
  const el=modalBody.value?.querySelector<HTMLElement>('.rrd-invalid[data-rrd-field]');if(!el)return;
  el.scrollIntoView({block:'nearest'});
  const control=el.querySelector<HTMLElement>('input:not([disabled]):not([readonly]),select:not([disabled]),textarea:not([disabled]),button:not([disabled])');
  control?.focus({preventScroll:true});
}
function receiveIssues(e:any){
  const data=e?.data?.data||e?.data;
  if(data?.fieldErrors&&typeof data.fieldErrors==='object'){serverIssues.value=data.fieldErrors;return true;}
  return false;
}
async function save(){if(busy.value||!ready.value||checkingContract.value)return;syncDate();attempted.value=true;serverIssues.value={};error.value='';let input;
if(Object.keys(clientIssues.value).length){await focusIssue();return;}
try{input=props.editId?parseReviewCreate(formBody(),year.value,undefined,!!historicalName.value):formBody();}catch(e){serverIssues.value=(e as {fieldErrors?:ReviewFieldErrors})?.fieldErrors||{};error.value=message(e);await focusIssue();return;}
busy.value=true;try{
if(!props.editId){const candidates=await $fetch<{rows:{id:number;sequenceNumber:number;code:string;incomingDate:string;incomingNumber:string;compositionNumber:string|null}[];hasMore:boolean}>('/api/lab/reviewed-documents/duplicates',{method:'POST',headers:{'x-space-rrd':'1','x-space-rrd-org':'1'},body:input,retry:0});if(candidates.rows.length){const list=candidates.rows.map(x=>`№ ${x.id} (${x.sequenceNumber} ${x.code}), ${x.incomingDate}, вх. ${x.incomingNumber}${x.compositionNumber?`, состав ${x.compositionNumber}`:''}`).join('\n');if(!window.confirm(`Найдены возможные совпадения:\n${list}${candidates.hasMore?'\nЕсть и другие совпадения.':''}\n\nСохранить как самостоятельную запись?`))return;}}
const payload=props.repeatId?{previousDocumentId:props.repeatId,input}:input;
if(!props.editId&&(attachmentFiles.value.length||attachmentLinks.value.length)){const form=new FormData();form.append('record',JSON.stringify(payload));for(const f of attachmentFiles.value)form.append('pdf',f);form.append('links',JSON.stringify(attachmentLinks.value));const result=await $fetch<{id:number;sequenceNumber:number;code:string}>('/api/lab/reviewed-documents/records-with-attachments',{method:'POST',headers:{'x-space-rrd':'1','x-space-rrd-org':'1'},body:form,retry:0});emit('saved',result);return;}
const r=await $fetch<{id:number;sequenceNumber:number;code:string}>(props.editId?`/api/lab/reviewed-documents/records/${props.editId}`:'/api/lab/reviewed-documents/records',{method:props.editId?'PATCH':'POST',headers:{'x-space-rrd':'1','x-space-rrd-org':'1'},body:props.editId?{version:version.value,input}:props.repeatId?{previousDocumentId:props.repeatId,input}:input,retry:0});emit('saved',r);}catch(e){const fieldFailure=receiveIssues(e);error.value=message(e)+(fieldFailure?'':' Если соединение прервалось, проверьте реестр перед повтором.');}finally{busy.value=false;if(issueCount.value)await focusIssue();}}
</script>
<template>
  <UModal :open="true" :fullscreen="expanded" :dismissible="false" :close="false" :title="title"
    :ui="{
      content: expanded
        ? 'space-lab-dialog w-screen max-w-none h-dvh max-h-dvh overflow-hidden flex flex-col'
        : 'space-lab-dialog w-[96vw] sm:max-w-[1280px] h-[88dvh] max-h-[94dvh] overflow-hidden flex flex-col',
      body: 'flex flex-col w-full min-w-0 min-h-0 flex-1 overflow-hidden p-0 sm:p-0',
      header: 'shrink-0', footer: 'shrink-0'
    }">
    <template #header>
      <ReviewDialogHead :title="title" icon="lucide:file-text" :busy="busy" :expanded="expanded" @toggle-size="expanded = !expanded" @close="cancel"/>
    </template>
    <template #body>
      <div ref="modalBody" class="rrd-shell">
        <nav v-if="ready" class="rrd-tabs" aria-label="Разделы карточки">
          <button v-for="t in sectionTabs" :key="t.id" type="button" :disabled="busy"
            :aria-pressed="tab===t.id" @click="tab=t.id">
            <Icon :name="t.icon" size="17"/>{{ t.name }}
            <Icon v-if="tabHasError(t.id)" name="lucide:alert-circle" class="rrd-tab-error" aria-label="Есть ошибки"/>
          </button>
        </nav>
        <div :key="tab" class="rrd-modal-body">
        <div v-if="loading" role="status">Загрузка карточки…</div>
        <div v-else-if="!ready"><p class="text-red-600" role="alert">{{ error }}</p><UButton @click="init">Повторить</UButton></div>
        <fieldset v-else :disabled="busy" class="rrd-form">
          <p v-if="repeatId" class="rrd-muted" role="status">Новое рассмотрение по записи № {{ repeatId }}. Укажите новую дату, входящий номер и результат. Проверьте перенесённые сведения.</p>
          <div v-if="tab==='main'" class="rrd-form-grid">
            <div class="rrd-wide rrd-group" role="group" aria-label="Основание рассмотрения и участники">
              <div class="rrd-wide rrd-basis-row"><span class="rrd-label">Основание рассмотрения</span><div class="rrd-inline"><label v-for="b in [{id:'none',label:'Без договора и письма'},{id:'contract',label:'Договор'},{id:'letter',label:'Гарантийное письмо'}] as const" :key="b.id"><input type="radio" name="rrd-basis" :value="b.id" :checked="!checkingContract && basis===b.id" @change="chooseBasis(b.id)"/> {{ b.label }}</label></div>
                <span v-if="contractState!=='idle'" class="rrd-muted rrd-contract-hint" role="status">
                  <template v-if="checkingContract">Проверяем договоры объекта…</template>
                  <template v-else-if="contractState==='single'">Договор выбран автоматически</template>
                  <template v-else-if="contractState==='empty'">У объекта нет действующих договоров</template>
                  <template v-else-if="contractState==='multiple'">У объекта несколько договоров. Выберите нужный из списка.</template>
                  <template v-else>Не удалось проверить договоры. Выберите основание вручную или <button type="button" @click="findContract">повторите поиск</button>.</template>
                </span>
              </div>
              <ReviewLookup v-if="basis==='contract'" v-bind="fieldAttrs('contractId')" :validation-error="fieldMessage('contractId')" :model-value="contract" label="Договор *" kind="contracts" :filters="{objectId:object?.id}" @update:model-value="chooseContract"/>
              <label v-if="basis==='letter'" class="rrd-field" v-bind="fieldAttrs('guaranteeLetterNumber')">№ гарантийного письма *<input v-model="letter" :aria-invalid="!!fieldMessage('guaranteeLetterNumber')" maxlength="500"/><span v-if="fieldMessage('guaranteeLetterNumber')" class="rrd-field-error">{{ fieldMessage('guaranteeLetterNumber') }}</span></label>
              <div class="rrd-field" v-bind="fieldAttrs('incomingDate')"><label for="rrd-in-date">Дата Входящего письма / задачи ОТД *</label><div class="rrd-date"><input id="rrd-in-date" v-model="incomingDate" :aria-invalid="!!fieldMessage('incomingDate')" placeholder="ДД.ММ.ГГГГ" maxlength="10" @blur="normalizeDate" @keydown.enter.prevent="normalizeDate"/><label class="calendar" title="Выбрать дату"><Icon name="lucide:calendar-days" size="17"/><input type="date" :max="today" aria-label="Календарь" @click="openCalendar" :value="normalizeReviewDate(incomingDate,year)?.iso||''" @change="incomingDate=($event.target as HTMLInputElement).value.split('-').reverse().join('.')"/></label></div><span v-if="fieldMessage('incomingDate')" class="rrd-field-error">{{ fieldMessage('incomingDate') }}</span></div>
              <label class="rrd-field" v-bind="fieldAttrs('incomingNumber')">№ Входящего письма / задачи ОТД *<input v-model="incomingNumber" :aria-invalid="!!fieldMessage('incomingNumber')" maxlength="500"/><span v-if="fieldMessage('incomingNumber')" class="rrd-field-error">{{ fieldMessage('incomingNumber') }}</span></label>
              <ReviewLookup v-bind="fieldAttrs('contractorId')" :validation-error="fieldMessage('contractorId')" v-model="contractor" label="Подрядчик *" kind="contractors" :filters="{objectId:object?.id}" hints/>
              <ReviewLookup v-bind="fieldAttrs('supplierId')" :validation-error="fieldMessage('supplierId')" :model-value="effectiveSupplier" :inherited="!supplier && !!contractor" @update:model-value="setSupplier" label="Поставщик смеси" kind="suppliers" :filters="{objectId:object?.id,contractorId:contractor?.id}" hints/>
              <div class="rrd-wide" v-bind="fieldAttrs('constructionLayerText')">
                <ReviewLookup v-bind="fieldAttrs('constructionLayerId')" :model-value="selectedLayer" @update:model-value="changeLayer"
                  label="Слой / конструктив" kind="layers" placeholder="Выберите или введите конструктив"
                  :validation-error="fieldMessage('constructionLayerId')||fieldMessage('constructionLayerText')"/>
              </div>
              <div v-if="props.editId" class="rrd-wide rrd-field" v-bind="fieldAttrs('reviewerIds')">
                <template v-if="historicalName"><span>Исполнитель</span>
                  <span>{{ shortName(historicalName) }} · из реестра 2025 года, без учётной записи</span>
                </template>
                <template v-else><span>Исполнитель *</span>
                  <input v-model="reviewerSearch" type="search" aria-label="Поиск исполнителя" placeholder="Поиск исполнителя…" @keydown.enter.prevent/>
                  <div class="rrd-reviewers" role="group" aria-label="Исполнитель" :aria-invalid="!!fieldMessage('reviewerIds')"><label v-for="r in visibleReviewers" :key="r.id"><input v-model="reviewerIds" type="checkbox" :value="r.id"/> {{ shortName(r.name) }}</label><span v-if="!visibleReviewers.length">Нет подходящих исполнителей.</span></div><span v-if="fieldMessage('reviewerIds')" class="rrd-field-error">{{ fieldMessage('reviewerIds') }}</span></template></div>
            </div>
            <div class="rrd-main-row rrd-wide rrd-group" role="group" aria-label="Объект и документ">
              <div v-if="repeatId" class="rrd-field" v-bind="fieldAttrs('objectId')"><span>Объект (не изменяется)</span><input :value="object?.name||''" :title="object?.name" readonly/><span v-if="fieldMessage('objectId')" class="rrd-field-error">{{ fieldMessage('objectId') }}</span></div><ReviewLookup v-else v-bind="fieldAttrs('objectId')" :validation-error="fieldMessage('objectId')" :model-value="object" label="Объект *" kind="objects" :filters="{contractId:contractFilterId}" @update:model-value="changeObject"/>
              <div v-if="editId||repeatId" class="rrd-field" v-bind="fieldAttrs('documentTypeId')"><span>Код документа (не изменяется)</span><input :value="type?.name||''" readonly/><span v-if="fieldMessage('documentTypeId')" class="rrd-field-error">{{ fieldMessage('documentTypeId') }}</span></div><ReviewLookup v-else v-bind="fieldAttrs('documentTypeId')" :validation-error="fieldMessage('documentTypeId')" :model-value="type" @update:model-value="changeCode" label="Код документа *" kind="types"/>
              <label class="rrd-field" v-bind="fieldAttrs('compositionNumber')">№ Состава<input v-model="composition" :aria-invalid="!!fieldMessage('compositionNumber')" maxlength="500" placeholder="Номер или прочерк"/><span v-if="fieldMessage('compositionNumber')" class="rrd-field-error">{{ fieldMessage('compositionNumber') }}</span></label>
              <ReviewLookup v-if="type?.code==='ТР'" class="rrd-wide" v-bind="fieldAttrs('additionalObjectId')" v-model="additionalObject" :validation-error="fieldMessage('additionalObjectId')" label="Второй объект регламента (если есть)" kind="objects"/>
            </div>
            <div v-if="!withoutMixture(type?.code)" class="rrd-wide rrd-group rrd-mixture" role="group" aria-label="Характеристики смеси">
              <ConcreteEditor v-if="concreteMode" v-bind="fieldAttrs('mixtureDescription')" class="rrd-wide"
                v-model="mixture" v-model:kind="mixtureKind" :parsed="parsedMixture" :unchanged="sameMixture"
                :issue="fieldMessage('mixtureDescription')"/>
              <ReviewLookup v-else :key="type?.id||0" class="rrd-wide" v-bind="fieldAttrs('mixtureDescription')" kind="mixtures"
                :disabled="!type" label="Смесь / карта" :filters="{typeId:type?.id}"
                :placeholder="type?'Выберите или введите обозначение':'Сначала выберите код документа'"
                :model-value="mixture?{id:0,name:mixture}:null" :validation-error="fieldMessage('mixtureDescription')"
                @update:model-value="mixture=$event?.name||''"/>
            </div>
            <div class="rrd-wide rrd-group" role="group" aria-label="Результат и примечание">
            <div class="rrd-wide rrd-field" v-bind="fieldAttrs('status')"><span>Результат рассмотрения *</span><div class="rrd-inline" role="group" aria-label="Результат рассмотрения" :aria-invalid="!!fieldMessage('status')"><label v-for="s in REVIEWED_DOCUMENT_STATUSES" :key="s.key"><input v-model="status" type="radio" :value="s.key"/> {{ s.label }}</label></div><span v-if="fieldMessage('status')" class="rrd-field-error">{{ fieldMessage('status') }}</span></div>
            <label class="rrd-wide rrd-field" v-bind="fieldAttrs('note')">Примечание<textarea v-model="note" :aria-invalid="!!fieldMessage('note')" rows="2" maxlength="10000"/><span v-if="fieldMessage('note')" class="rrd-field-error">{{ fieldMessage('note') }}</span></label>
            </div>
          </div>
          <div v-else-if="tab==='materials'" class="rrd-lines" v-bind="fieldAttrs('materials')"><p v-if="fieldMessage('materials')" class="rrd-field-error" role="alert">{{ fieldMessage('materials') }}</p>
            <p class="rrd-muted">Одна запись может содержать несколько компонентов. Сначала предлагаются сочетания из истории. Для нового варианта выберите «Показать все». Для отсутствующих данных оставьте поля пустыми.</p>
            <div v-for="(line,i) in lines" :key="line.key" class="rrd-line"><span class="rrd-line-number">{{ i+1 }}</span><ReviewLookup :model-value="line.material" label="Материал" kind="materials" :filters="{typeId:type?.id,objectId:object?.id,supplierId:effectiveSupplier?.id}" hints @update:model-value="changeMaterial(line,$event)"/><ReviewLookup v-model="line.manufacturer" label="Производитель" kind="manufacturers" :filters="{objectId:object?.id,contractorId:contractor?.id,typeId:type?.id,supplierId:effectiveSupplier?.id,materialId:line.material?.id}" hints/><UButton color="error" variant="ghost" icon="lucide:trash-2" aria-label="Удалить строку" @click="lines.splice(i,1);notify('Строка удалена из формы','','info')"/></div>
            <UButton icon="lucide:plus" variant="outline" :disabled="lines.length>=200||(status!=='RECOMMENDED'&&lines.length>=1)" @click="lines.push(newLine());notify('Добавлена строка материала','','info')">Материал — производитель</UButton>
            <p v-if="status!=='RECOMMENDED'" class="rrd-muted">Дополнительные строки доступны для рекомендованных документов.</p>
          </div>
          <div v-else class="rrd-file-panel" v-bind="fieldAttrs('attachments')"><p v-if="fieldMessage('attachments')" class="rrd-field-error" role="alert">{{ fieldMessage('attachments') }}</p><p v-if="editId" class="rrd-muted">Для добавления или удаления вложений откройте сохранённую запись и вкладку «Документы».</p><AttachmentDraft v-else v-model:files="attachmentFiles" v-model:links="attachmentLinks"/></div>
        </fieldset>
      </div>
      </div>
    </template>
    <template #footer><div class="rrd-footer"><span v-if="!issueCount&&!error&&!mixtureBlocked" class="rrd-muted">* Обязательные поля</span><button v-if="mixtureBlocked" type="button" class="text-sm text-amber-700 dark:text-amber-300 underline" @click="showMixture">Уточните характеристики смеси</button><p v-if="issueCount" role="alert" class="rrd-field-error">Запись не сохранена. Проверьте выделенные поля ({{ issueCount }}).</p><p v-if="error&&ready" role="alert" class="text-red-600 dark:text-red-400">{{ error }}</p><div class="rrd-inline justify-end"><UButton color="neutral" variant="outline" :disabled="busy" @click="cancel">Отменить</UButton><UButton :loading="busy" :disabled="!ready||busy||mixtureBlocked||checkingContract" icon="lucide:save" @click="save">Сохранить запись</UButton></div></div></template>
  </UModal>
</template>
<style scoped>
.rrd-modal-body { box-sizing: border-box; width: 100%; min-width: 0; padding: 16px 20px; }
@media (max-width: 700px) { .rrd-modal-body { padding: 12px; } }
.rrd-form{border:0;min-width:0;width:100%;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}.rrd-inline{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.rrd-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 14px}.rrd-wide{grid-column:1/-1}.rrd-field{display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:500;min-width:0}.rrd-label{font-size:12px;font-weight:500}.rrd-field input:not([type=checkbox]):not([type=radio]),.rrd-field textarea,.rrd-field select{border:1px solid var(--space-erg-line,var(--ui-border));border-radius:5px;background:var(--space-erg-panel,var(--ui-bg));color:inherit;padding:7px 9px;min-width:0;width:100%;font-size:13px;min-height:34px}.rrd-field .rrd-inline input{flex:1;width:auto}.rrd-inline label,.rrd-reviewers label{font-size:13px;font-weight:400;display:flex;align-items:center;gap:5px}.rrd-reviewers{display:flex;flex-wrap:wrap;gap:6px 15px;padding:7px;border:1px solid var(--ui-border);border-radius:5px;max-height:150px;overflow:auto}.rrd-lines{display:flex;flex-direction:column;gap:8px}.rrd-line{display:grid;grid-template-columns:24px minmax(0,1fr) minmax(0,1fr) 36px;align-items:start;gap:8px;padding:7px;background:var(--space-erg-raised,var(--ui-bg-elevated));border-radius:5px}.rrd-line-number{padding-top:24px;font-size:12px}.rrd-muted{font-size:12px;color:var(--space-erg-muted,var(--ui-text-muted))}.rrd-footer{width:100%;display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:13px}.rrd-footer .rrd-inline{justify-content:flex-end;margin-inline-start:auto}@media(max-width:700px){.rrd-form-grid{grid-template-columns:1fr}.rrd-line{grid-template-columns:24px minmax(0,1fr) 36px}.rrd-line :deep(.rrd-lookup){grid-column:2}.rrd-line :deep(button[aria-label="Удалить строку"]){grid-column:3;grid-row:1}}
.rrd-field input[aria-invalid="true"]{border-color:var(--ui-error,#dc2626)}
/* Field errors use the same accessible error color in both themes. */
.rrd-invalid input:not([type=checkbox]):not([type=radio]),.rrd-invalid select,.rrd-invalid textarea,.rrd-invalid .rrd-reviewers,.rrd-invalid :deep(.rrd-choice){border-color:var(--ui-error,#dc2626)!important;box-shadow:0 0 0 1px var(--ui-error,#dc2626)}
.rrd-invalid[data-rrd-field="status"] .rrd-inline,.rrd-invalid[data-rrd-field="materials"],.rrd-invalid[data-rrd-field="attachments"]{outline:1px solid var(--ui-error,#dc2626);outline-offset:2px;border-radius:5px;padding:5px}
.rrd-field-error{color:var(--ui-error,#dc2626);font-size:12px;font-weight:500;line-height:1.35}.rrd-tab-error{color:var(--ui-error,#dc2626)}

.rrd-shell{box-sizing:border-box;width:100%;min-width:0;flex:1 1 0%;--accent:var(--ui-primary,#215bd8);--pad:clamp(14px,2.2vw,30px);--line:var(--space-erg-line,var(--ui-border));height:100%;min-height:0;display:flex;flex-direction:column}
.rrd-tabs{display:flex;align-items:stretch;padding-inline:var(--pad);gap:clamp(15px,2.3vw,32px);flex:none;overflow:auto;border-bottom:1px solid var(--line);scrollbar-width:thin}
.rrd-tabs button{display:flex;gap:7px;align-items:center;flex-shrink:0;cursor:pointer;padding:15px 0 12px;color:var(--space-erg-muted,var(--ui-text-muted));border-bottom:3px solid transparent;font-size:14px;font-weight:600;white-space:nowrap}
.rrd-tabs button[aria-pressed=true]{color:var(--accent);border-color:currentColor}
.rrd-tabs button:hover{color:var(--accent)}
.rrd-modal-body{flex:1;min-height:0;overflow:auto;padding:12px var(--pad) 16px;overscroll-behavior:contain}
.rrd-group{
  display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 18px;align-items:start;
  min-width:0;margin-inline:-12px;padding:10px 12px;row-gap:10px;border-radius:9px;
  background:color-mix(in srgb,var(--space-erg-panel,var(--ui-bg)) 96%,var(--space-erg-text,var(--ui-text)));
}
.rrd-contract-hint{line-height:1.4}
.rrd-contract-hint button{cursor:pointer;color:var(--accent);text-decoration:underline;text-underline-offset:2px}

.rrd-main-row :deep([data-rrd-field="objectId"]){grid-column:1/-1;min-width:0;width:100%}
.rrd-main-row :deep(.rrd-choice[aria-expanded="false"] > span:first-child){font-weight:550}
.rrd-main-row [data-rrd-field="objectId"] input[readonly]{text-overflow:ellipsis}
.rrd-form-grid{min-width:0;width:100%;gap:12px 18px;align-items:start}
.rrd-form-grid :deep(.rrd-label),.rrd-form-grid .rrd-field{font-size:13px}
.rrd-form-grid :deep(.rrd-choice),.rrd-form-grid :is(input,textarea,select){border-radius:7px}
.rrd-form-grid :deep(.rrd-lookup-bar){min-width:0}
.rrd-form-grid :is(input[type=radio],input[type=checkbox]){accent-color:var(--accent)}
/* Use the palette foreground for contrast in every light and dark scheme. */
.rrd-form-grid{gap:14px}
.rrd-group,.rrd-line,.rrd-file-panel{
  background:color-mix(in srgb,var(--space-erg-panel,var(--ui-bg)) 94%,var(--space-erg-text,var(--ui-text)));
  border:1px solid color-mix(in srgb,var(--space-erg-text,var(--ui-text)) 14%,transparent);
  border-radius:9px
}
.rrd-group.rrd-main-row,.rrd-group.rrd-mixture{
  background:color-mix(in srgb,var(--space-erg-panel,var(--ui-bg)) 92%,var(--accent));
}
.rrd-file-panel{padding:12px}
.rrd-line{padding:10px}
.rrd-group :deep(.mix){background:transparent}
.rrd-group .rrd-choice:disabled{opacity:.65}
:is(.dark *) .rrd-form-grid .rrd-group,:is(.dark *) .rrd-file-panel,:is(.dark *) .rrd-line{
  background:color-mix(in srgb,var(--space-erg-panel,var(--ui-bg)) 89%,var(--space-erg-text,var(--ui-text)))
}
.rrd-form-grid [data-rrd-field="status"],.rrd-form-grid .rrd-basis-row{flex-direction:row;align-items:center;flex-wrap:wrap;display:flex;column-gap:20px;row-gap:7px}
.rrd-form-grid [data-rrd-field="status"]>span:first-child,.rrd-form-grid .rrd-basis-row>.rrd-label{font-weight:600}
.rrd-form-grid :is([data-rrd-field="constructionLayerText"],[data-rrd-field="contractId"],[data-rrd-field="guaranteeLetterNumber"]){grid-column:1/-1}
@media(max-width:700px){.rrd-form-grid,.rrd-group{grid-template-columns:minmax(0,1fr);gap:10px}.rrd-group{margin-inline:-8px;padding:10px 8px}}
@media(max-width:560px){.rrd-tabs{gap:14px}.rrd-tabs button{font-size:12px}.rrd-footer .rrd-muted{display:none}.rrd-footer .rrd-inline{gap:6px}.rrd-modal-body{padding-block:12px}}

.rrd-date{position:relative;min-width:0}.rrd-date #rrd-in-date{padding-right:45px}
.calendar{position:absolute;right:1px;top:1px;bottom:1px;width:40px;display:grid;place-items:center;cursor:pointer;overflow:hidden;color:var(--space-erg-muted,var(--ui-text-muted));border-left:1px solid var(--line)}
.calendar input[type="date"]{position:absolute;inset:0;opacity:0;cursor:pointer;min-width:0;min-height:0;height:100%;width:100%;padding:0}
.calendar input::-webkit-calendar-picker-indicator{position:absolute;inset:0;width:100%;cursor:pointer;height:100%}
.calendar:focus-within{outline:2px solid var(--accent);outline-offset:-2px}
@media(max-width:560px){.rrd-tabs{display:grid;grid-template-columns:1fr 1.3fr 1fr;gap:7px}.rrd-tabs button{white-space:normal;font-size:11.5px;line-height:1.22;text-align:center;justify-content:center;padding-block:9px;gap:2px}.rrd-tabs button>:first-child{display:none}}
</style>