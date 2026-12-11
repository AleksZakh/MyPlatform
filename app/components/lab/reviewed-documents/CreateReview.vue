<script setup lang="ts">
import ReviewLookup from './ReviewLookup.vue';
import { REVIEWED_DOCUMENT_STATUSES } from '~~/shared/lab-reviewed-documents/catalog';
import { parseReviewCreate, normalizeReviewBst, type ReviewOption } from '~~/shared/lab-reviewed-documents/create';
import { normalizeReviewDate } from '~~/shared/lab-reviewed-documents/date';
const emit=defineEmits<{close:[];saved:[{id:number;sequenceNumber:number;code:string}]}>();
const tab=ref<'main'|'materials'|'files'>('main'),busy=ref(false),loading=ref(true),error=ref(''),ready=ref(false),reviewers=ref<ReviewOption[]>([]),reviewerIds=ref<number[]>([]),year=ref(new Date().getFullYear());
const object=ref<ReviewOption|null>(null),contract=ref<ReviewOption|null>(null),supplier=ref<ReviewOption|null>(null),contractor=ref<ReviewOption|null>(null),layer=ref<ReviewOption|null>(null),type=ref<ReviewOption|null>(null);
const basis=ref<'none'|'contract'|'letter'>('none'),letter=ref(''),incomingDate=ref(''),incomingNumber=ref(''),layerMode=ref<'none'|'dictionary'|'text'>('none'),layerText=ref(''),mixture=ref(''),composition=ref(''),status=ref<''|'RECOMMENDED'|'NOT_RECOMMENDED'>(''),note=ref('');
let rowKey=0;const newLine=()=>({key:++rowKey,material:null as ReviewOption|null,manufacturer:null as ReviewOption|null});const lines=ref([newLine()]);
const message=(e:any)=>e?.data?.data?.message||e?.data?.message||e?.message||'Операция не выполнена.';
async function init(){loading.value=true;ready.value=false;error.value='';try{const r=await $fetch<{reviewers:ReviewOption[];actorId:number;year:number}>('/api/lab/reviewed-documents/form',{retry:0});reviewers.value=r.reviewers;year.value=r.year;reviewerIds.value=r.reviewers.some(x=>x.id===r.actorId)?[r.actorId]:[];ready.value=true;if(!r.reviewers.length)error.value='Нет активных зарегистрированных сотрудников центрального ОЛК в кэше AD.';}catch(e){error.value=message(e);}finally{loading.value=false;}}
onMounted(init);
function changeObject(v:ReviewOption|null){if(object.value?.id!==v?.id){supplier.value=null;contractor.value=null;}object.value=v;}
function changeContract(v:ReviewOption|null){if(contract.value?.id!==v?.id){object.value=null;supplier.value=null;contractor.value=null;}contract.value=v;}
// Selecting a contract after an object keeps the already filtered, valid object.
function chooseContract(v:ReviewOption|null){if(object.value&&v){contract.value=v;}else changeContract(v);}
function normalizeDate(){const d=normalizeReviewDate(incomingDate.value,year.value);if(d)incomingDate.value=d.display;}
function cancel(){if(!busy.value&&window.confirm('Закрыть карточку без сохранения?'))emit('close');}
async function save(){if(busy.value||!ready.value)return;error.value='';let input;
try{if(basis.value==='contract'&&!contract.value)throw Error('Выберите договор.');if(basis.value==='letter'&&(!letter.value.trim()||['-','—'].includes(letter.value.trim())))throw Error('Укажите номер гарантийного письма.');if(layerMode.value==='dictionary'&&!layer.value)throw Error('Выберите конструктив.');if(layerMode.value==='text'&&(!layerText.value.trim()||['-','—'].includes(layerText.value.trim())))throw Error('Укажите конструктив.');
if(type.value?.code==='БСТ'&&mixture.value.trim()&&!['-','—'].includes(mixture.value.trim())&&!normalizeReviewBst(mixture.value))throw Error('Для БСТ укажите В, П, F1/F2 и W. Неоднозначный индекс вводите через пробел: F1 150.');
input=parseReviewCreate({objectId:object.value?.id,contractId:basis.value==='contract'?contract.value?.id:null,guaranteeLetterNumber:basis.value==='letter'?letter.value:null,incomingDate:incomingDate.value,incomingNumber:incomingNumber.value,supplierId:supplier.value?.id??null,contractorId:contractor.value?.id,constructionLayerId:layerMode.value==='dictionary'?layer.value?.id:null,constructionLayerText:layerMode.value==='text'?layerText.value:null,mixtureDescription:mixture.value,documentTypeId:type.value?.id,compositionNumber:composition.value,status:status.value,note:note.value,reviewerIds:reviewerIds.value,materials:lines.value.map(x=>({materialId:x.material?.id??null,manufacturerId:x.manufacturer?.id??null}))},year.value);
}catch(e){error.value=message(e);return;}
busy.value=true;try{const r=await $fetch<{id:number;sequenceNumber:number;code:string}>('/api/lab/reviewed-documents/records',{method:'POST',headers:{'x-space-rrd':'1'},body:input,retry:0});emit('saved',r);}catch(e){error.value=message(e)+' Если соединение прервалось, проверьте реестр перед повтором.';}finally{busy.value=false;}}
</script>
<template>
  <UModal :open="true" :dismissible="false" :close="false" :ui="{content:'space-lab-dialog w-[96vw] sm:max-w-[1280px] h-[88dvh] max-h-[94dvh] flex flex-col',body:'min-h-0 flex-1 overflow-auto p-0 sm:p-0',header:'shrink-0',footer:'shrink-0'}" title="Создание записи РРД">
    <template #header><div class="rrd-modal-header"><Icon name="streamline-freehand-color:office-stamp-document" size="25"/><h2>Создание записи РРД</h2><UButton icon="lucide:x" color="neutral" variant="ghost" :disabled="busy" aria-label="Закрыть" @click="cancel"/></div></template>
    <template #body>
      <div class="rrd-modal-body">
        <div v-if="loading" role="status">Загрузка списка проверяющих…</div>
        <div v-else-if="!ready"><p class="text-red-600" role="alert">{{ error }}</p><UButton @click="init">Повторить</UButton></div>
        <fieldset v-else :disabled="busy" class="rrd-form">
          <nav class="rrd-tabs" aria-label="Разделы карточки"><UButton v-for="t in [{id:'main',name:'Основные сведения'},{id:'materials',name:'Материалы и производители'},{id:'files',name:'Документы'}] as const" :key="t.id" :color="tab===t.id?'primary':'neutral'" :variant="tab===t.id?'solid':'outline'" @click="tab=t.id">{{ t.name }}</UButton></nav>
          <div v-if="tab==='main'" class="rrd-form-grid">
            <div class="rrd-wide"><span class="rrd-label">Основание рассмотрения</span><div class="rrd-inline"><label v-for="b in [{id:'none',label:'Без договора и письма'},{id:'contract',label:'Договор'},{id:'letter',label:'Гарантийное письмо'}] as const" :key="b.id"><input v-model="basis" type="radio" :value="b.id" @change="contract=null;letter=''"/> {{ b.label }}</label></div></div>
            <ReviewLookup v-if="basis==='contract'" :model-value="contract" label="Договор *" kind="contracts" :filters="{objectId:object?.id}" @update:model-value="chooseContract"/>
            <label v-if="basis==='letter'" class="rrd-field">№ гарантийного письма *<input v-model="letter" maxlength="500"/></label>
            <ReviewLookup :model-value="object" label="Объект *" kind="objects" :filters="{contractId:contract?.id}" @update:model-value="changeObject"/>
            <label class="rrd-field">Дата входящего письма / задачи ОТД *<div class="rrd-inline"><input v-model="incomingDate" placeholder="ДД.ММ.ГГГГ" maxlength="10" @blur="normalizeDate" @keydown.enter.prevent="normalizeDate"/><input type="date" aria-label="Календарь" :value="normalizeReviewDate(incomingDate,year)?.iso||''" @change="incomingDate=($event.target as HTMLInputElement).value.split('-').reverse().join('.')"/></div></label>
            <label class="rrd-field">№ входящего письма / задачи ОТД *<input v-model="incomingNumber" maxlength="500"/></label>
            <div class="rrd-wide rrd-field"><span>Проверил *</span><div class="rrd-reviewers"><label v-for="r in reviewers" :key="r.id"><input v-model="reviewerIds" type="checkbox" :value="r.id"/> {{ r.name }}</label><span v-if="!reviewers.length">Нет доступных проверяющих.</span></div></div>
            <ReviewLookup v-model="contractor" label="Подрядчик *" kind="contractors" :filters="{objectId:object?.id}" hints/>
            <ReviewLookup v-model="supplier" label="Поставщик смеси (не указан — прочерк)" kind="suppliers" :filters="{objectId:object?.id}" hints/>
            <div class="rrd-field"><span>Слой / конструктив</span><select v-model="layerMode"><option value="none">Не указан — прочерк</option><option value="dictionary">Из справочника</option><option value="text">Ручной ввод</option></select><ReviewLookup v-if="layerMode==='dictionary'" v-model="layer" kind="layers" label="Конструктив"/><input v-if="layerMode==='text'" v-model="layerText" maxlength="2000" placeholder="Введите конструктив"/></div>
            <ReviewLookup v-model="type" label="Код документа *" kind="types"/>
            <label class="rrd-field">Смесь / карта<input v-model="mixture" maxlength="2000" placeholder="Обозначение или прочерк"/><span v-if="type?.code==='БСТ'" class="rrd-muted">Например: В25 П4 F1 300 W8. Метод F1/F2 укажите явно.</span></label>
            <label class="rrd-field">№ состава<input v-model="composition" maxlength="500" placeholder="Номер или прочерк"/></label>
            <div class="rrd-wide rrd-field"><span>Статус рассмотрения *</span><div class="rrd-inline"><label v-for="s in REVIEWED_DOCUMENT_STATUSES" :key="s.key"><input v-model="status" type="radio" :value="s.key"/> {{ s.label }}</label></div></div>
            <label class="rrd-wide rrd-field">Примечание<textarea v-model="note" rows="2" maxlength="10000"/></label>
          </div>
          <div v-else-if="tab==='materials'" class="rrd-lines">
            <p class="rrd-muted">Одна запись может содержать несколько компонентов. Если связи не настроены, доступен весь справочник. Для отсутствующих данных оставьте поля пустыми.</p>
            <div v-for="(line,i) in lines" :key="line.key" class="rrd-line"><span class="rrd-line-number">{{ i+1 }}</span><ReviewLookup :model-value="line.material" label="Материал" kind="materials" :filters="{typeId:type?.id}" hints @update:model-value="line.material=$event;line.manufacturer=null"/><ReviewLookup v-model="line.manufacturer" label="Производитель" kind="manufacturers" :filters="{supplierId:supplier?.id,materialId:line.material?.id}" hints/><UButton color="error" variant="ghost" icon="lucide:trash-2" aria-label="Удалить строку" @click="lines.splice(i,1)"/></div>
            <UButton icon="lucide:plus" variant="outline" :disabled="lines.length>=200||(status!=='RECOMMENDED'&&lines.length>=1)" @click="lines.push(newLine())">Материал — производитель</UButton>
            <p v-if="status!=='RECOMMENDED'" class="rrd-muted">Дополнительные строки доступны для рекомендованных документов.</p>
          </div>
          <div v-else class="rrd-muted">Прикрепление PDF и внешних ссылок появится в v0.7. Сейчас запись сохраняется без вложений.</div>
        </fieldset>
      </div>
    </template>
    <template #footer><div class="rrd-footer"><p v-if="error&&ready" role="alert" class="text-red-600 dark:text-red-400">{{ error }}</p><div class="rrd-inline justify-end"><UButton color="neutral" variant="outline" :disabled="busy" @click="cancel">Отменить</UButton><UButton :loading="busy" :disabled="!ready||!reviewers.length||busy" icon="lucide:save" @click="save">Сохранить запись</UButton></div></div></template>
  </UModal>
</template>
<style scoped>
.rrd-modal-body { box-sizing: border-box; width: 100%; min-width: 0; padding: 16px 20px; }
@media (max-width: 700px) { .rrd-modal-body { padding: 12px; } }
.rrd-modal-header{display:flex;align-items:center;gap:8px;width:100%}.rrd-modal-header h2{flex:1;font-size:17px;font-weight:600}.rrd-form{border:0;min-width:0;padding:0;display:flex;flex-direction:column;gap:10px}.rrd-tabs,.rrd-inline{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.rrd-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 14px}.rrd-wide{grid-column:1/-1}.rrd-field{display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:500;min-width:0}.rrd-label{font-size:12px;font-weight:500}.rrd-field input:not([type=checkbox]):not([type=radio]),.rrd-field textarea,.rrd-field select{border:1px solid var(--space-erg-line,var(--ui-border));border-radius:5px;background:var(--space-erg-panel,var(--ui-bg));color:inherit;padding:7px 9px;min-width:0;width:100%;font-size:13px;min-height:34px}.rrd-field .rrd-inline input{flex:1;width:auto}.rrd-inline label,.rrd-reviewers label{font-size:13px;font-weight:400;display:flex;align-items:center;gap:5px}.rrd-reviewers{display:flex;flex-wrap:wrap;gap:6px 15px;padding:7px;border:1px solid var(--ui-border);border-radius:5px;max-height:150px;overflow:auto}.rrd-lines{display:flex;flex-direction:column;gap:8px}.rrd-line{display:grid;grid-template-columns:24px minmax(0,1fr) minmax(0,1fr) 36px;align-items:start;gap:8px;padding:7px;background:var(--space-erg-raised,var(--ui-bg-elevated));border-radius:5px}.rrd-line-number{padding-top:24px;font-size:12px}.rrd-muted{font-size:12px;color:var(--space-erg-muted,var(--ui-text-muted))}.rrd-footer{width:100%;display:flex;flex-direction:column;gap:6px;font-size:13px}.rrd-footer .rrd-inline{justify-content:flex-end}@media(max-width:700px){.rrd-form-grid{grid-template-columns:1fr}.rrd-line{grid-template-columns:24px minmax(0,1fr) 36px}.rrd-line :deep(.rrd-lookup){grid-column:2}.rrd-line :deep(button[aria-label="Удалить строку"]){grid-column:3;grid-row:1}}
</style>
