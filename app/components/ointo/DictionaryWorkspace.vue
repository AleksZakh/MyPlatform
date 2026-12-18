<script setup lang="ts">
import { useId, computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import Modal from '../work/Modal.vue';
import ReferencePicker from './ReferencePicker.vue';
import { OINTO_DICTIONARIES_RESOURCE, OINTO_DICTIONARY_TABS, OINTO_LOCATION_KINDS, type OintoDictionaryInput, type OintoDictionaryKind, type OintoDictionaryList, type OintoDictionaryRow } from '~~/shared/ointo-dictionaries';
const dictionaryFormId=useId()
const tab=ref<OintoDictionaryKind>('catalog'),q=ref(''),archived=ref(false),page=ref(1),total=ref(0),rows=ref<OintoDictionaryRow[]>([]),busy=ref(false),error=ref(''),saving=ref(false),formError=ref(''),notice=ref('');
const canCreate=ref(false),canUpdate=ref(false),editor=ref(false),current=ref<OintoDictionaryRow|null>(null);
const form=ref<OintoDictionaryInput>({code:'',name:'',isActive:true});
const currentTab=computed(()=>OINTO_DICTIONARY_TABS.find(t=>t.key===tab.value)!);
const pages=computed(()=>Math.max(1,Math.ceil(total.value/50)));
let generation=0,timer:ReturnType<typeof setTimeout>|undefined;
function errorMessage(e:any,fallback:string){return e?.data?.data?.message||e?.data?.message||fallback;}
async function permissions(){try{const [c,u]=await Promise.all(['CREATE','UPDATE'].map(action=>$fetch<{allowed:boolean}>('/api/access/check',{query:{resource:OINTO_DICTIONARIES_RESOURCE,action}})));canCreate.value=!!c?.allowed;canUpdate.value=!!u?.allowed;}catch{canCreate.value=false;canUpdate.value=false;}}
async function load(){const g=++generation;busy.value=true;error.value='';try{const r=await $fetch<OintoDictionaryList>(`/api/ointo/dictionaries/${tab.value}`,{query:{q:q.value,page:String(page.value),archived:archived.value?'1':'0'}});if(g!==generation)return;total.value=r.total;if(page.value>Math.max(1,Math.ceil(r.total/r.pageSize))){page.value=Math.max(1,Math.ceil(r.total/r.pageSize));return;}rows.value=r.data;}catch(e){if(g===generation){rows.value=[];total.value=0;error.value=errorMessage(e,'Не удалось загрузить справочник.');}}finally{if(g===generation)busy.value=false;}}
function schedule(){clearTimeout(timer);++generation;rows.value=[];busy.value=true;timer=setTimeout(load,200);}
watch([tab,q,archived],()=>{page.value=1;notice.value='';schedule();});watch(page,()=>schedule());
onMounted(()=>{void permissions();void load();});onBeforeUnmount(()=>{++generation;clearTimeout(timer);});
function orgLabel(value:string,code?:string){
 if(tab.value!=='orgDepartments' && tab.value!=='territories')return value;
 if(/^оинто$/iu.test(value.trim())) return 'ОИТО';
 if(/^оито$/iu.test(value.trim()) && (code==='LEGACY-DEPT-329844F06CE314A0CC383D7F'||code==='LEGACY-TERR-329844F06CE314A0CC383D7F')) return 'ОИТО (архив, уточнить)';
 return value;
}
function open(row:OintoDictionaryRow|null){current.value=row;formError.value='';const f:OintoDictionaryInput={code:row?.code||'',name:orgLabel(row?.name||'',row?.code),isActive:row?.isActive??true};if(row)f.version=row.version;
if(tab.value==='units'){f.symbol=row?.symbol||'';f.decimalPlaces=row?.decimalPlaces??0;}
if(tab.value==='locations'){f.kind=row?.kind||'WAREHOUSE';f.parentId=row?.parentId??null;}
if(tab.value==='catalog'){f.shortName=row?.shortName??null;f.typeId=row?.typeId;f.unitId=row?.unitId;f.trackingMode=row?.trackingMode||'SERIAL';f.manufacturerId=row?.manufacturerId??null;f.model=row?.model??null;}
form.value=f;editor.value=true;}
async function save(){if(saving.value)return;const id=current.value?.id;const kind=tab.value;saving.value=true;formError.value='';try{await $fetch(`/api/ointo/dictionaries/${kind}${id?`/${id}`:''}`,{method:id?'PUT':'POST',body:{...form.value,name:current.value && form.value.name===orgLabel(current.value.name,current.value.code)?current.value.name:orgLabel(form.value.name)}});editor.value=false;notice.value='Изменения сохранены.';await load();}catch(e){formError.value=errorMessage(e,'Не удалось сохранить запись.');}finally{saving.value=false;}}
function details(r:OintoDictionaryRow){switch(tab.value){case 'catalog':return [r.typeName,r.trackingMode==='SERIAL'?'Поштучно':'Количественно',r.unitName,r.manufacturerName,r.model].filter(Boolean).join(' · ');case 'units':return `${r.symbol||''} · знаков после запятой: ${r.decimalPlaces}`;case 'locations':return `${OINTO_LOCATION_KINDS.find(x=>x.value===r.kind)?.label||r.kind}${r.parentName?' · '+r.parentName:''}`;default:return '';}}
</script>
<template>
<section class="ointo-dictionaries" aria-label="Справочники ОИТО">
  <div class="work-tabs ointo-tabs"><button v-for="t in OINTO_DICTIONARY_TABS" :key="t.key" type="button" :aria-pressed="tab===t.key" @click="tab=t.key"><Icon :name="t.icon" /> {{ t.label }}</button></div>
  <div class="ointo-tools work-actions"><label class="ointo-search"><span class="sr-only">Поиск</span><input v-model="q" type="search" maxlength="200" placeholder="Поиск по коду или наименованию" /></label><button type="button" :disabled="!q && !archived" title="Сбросить фильтры" @click="q='';archived=false">Очистить</button><label class="work-check"><input v-model="archived" type="checkbox" /> Показать архивные</label><button type="button" :disabled="busy" @click="load()">Обновить</button><span class="ointo-spacer"/><button v-if="canCreate" class="work-primary" type="button" @click="open(null)"><Icon name="lucide:plus"/> Добавить</button></div>
  <p v-if="notice" class="work-muted" role="status">{{ notice }}</p><p v-if="error" class="work-error" role="alert">{{ error }}</p>
  <div class="work-table-wrap ointo-table" :aria-busy="busy"><table><thead><tr><th scope="col">Код</th><th scope="col">Наименование</th><th v-if="['catalog','units','locations'].includes(tab)" scope="col">Характеристики</th><th scope="col">Состояние</th><th v-if="canUpdate" scope="col">Действия</th></tr></thead><tbody><tr v-for="r in rows" :key="r.id"><td class="ointo-code">{{ r.code }}</td><td>{{ orgLabel(r.name,r.code) }}<small v-if="r.shortName" class="work-muted">{{ r.shortName }}</small></td><td v-if="['catalog','units','locations'].includes(tab)">{{ details(r) }}</td><td>{{ r.isActive?'Действует':'В архиве' }}</td><td v-if="canUpdate"><button type="button" :aria-label="`Редактировать ${orgLabel(r.name,r.code)}`" title="Редактировать" @click="open(r)"><Icon name="lucide:pencil" /></button></td></tr></tbody></table><p v-if="!rows.length && !error" class="work-empty">{{ busy?'Загрузка…':'Нет записей' }}</p></div>
  <div class="ointo-pagination work-actions"><span class="work-muted">Записей: {{ total }}</span><span class="ointo-spacer"/><button type="button" :disabled="page<=1||busy" @click="page--">‹</button><span>{{ page }} / {{ pages }}</span><button type="button" :disabled="page>=pages||busy" @click="page++">›</button></div>
  <Modal v-if="editor" :title="current?'Редактирование':'Новая запись'" :subtitle="currentTab.label" grey-header expandable :prevent-close="saving" @close="editor=false">
    <form :id="dictionaryFormId" class="work-form ointo-form" @submit.prevent="save"><fieldset :disabled="saving">
      <div class="work-two"><label>Код<input v-model="form.code" :disabled="!!current" required maxlength="80" placeholder="Например: TOOL_001" /></label><label>Наименование<input v-model="form.name" required maxlength="512" /></label></div>
      <template v-if="tab==='units'"><div class="work-two"><label>Обозначение<input v-model="form.symbol" required maxlength="32" /></label><label>Точность количества<input v-model.number="form.decimalPlaces" :disabled="!!current" required type="number" min="0" max="6" step="1" /></label></div></template>
      <template v-if="tab==='locations'"><label>Тип места<select v-model="form.kind" required><option v-for="k in OINTO_LOCATION_KINDS" :key="k.value" :value="k.value">{{ k.label }}</option></select></label><ReferencePicker kind="locations" :model-value="form.parentId??null" :exclude-id="current?.id" :current-name="current?.parentName" label="Родительское место" @update:model-value="form.parentId=$event" /></template>
      <template v-if="tab==='catalog'"><label>Внутреннее наименование<input v-model="form.shortName" maxlength="255" /></label><label>Способ учёта<select v-model="form.trackingMode" :disabled="!!current"><option value="SERIAL">Поштучный</option><option value="QUANTITY">Количественный</option></select></label><div class="work-two"><ReferencePicker kind="types" :model-value="form.typeId??null" :current-name="current?.typeName" label="Тип имущества" required @update:model-value="form.typeId=$event??undefined"/><ReferencePicker kind="units" :model-value="form.unitId??null" :current-name="current?.unitName" label="Единица измерения" required :disabled="!!current" @update:model-value="form.unitId=$event??undefined"/></div><ReferencePicker kind="manufacturers" :model-value="form.manufacturerId??null" :current-name="current?.manufacturerName" label="Производитель" @update:model-value="form.manufacturerId=$event"/><label>Модель<input v-model="form.model" maxlength="255" /></label></template>
      <label class="work-check"><input v-model="form.isActive" type="checkbox" /> Действующая запись (снять для архивирования)</label>
      <p v-if="formError" class="work-error" role="alert">{{ formError }}</p>
    </fieldset></form>
    <template #footer>
      <button type="button" :disabled="saving" @click="editor=false">Отмена</button>
      <button type="submit" :form="dictionaryFormId" :disabled="saving" class="work-primary">{{ saving?'Сохранение…':'Сохранить' }}</button>
    </template>
  </Modal>
</section>
</template>
<style scoped>
.ointo-dictionaries{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;min-width:0;gap:8px;overflow:hidden}.ointo-tabs{padding-bottom:5px;flex:none}.ointo-tabs button{display:inline-flex;align-items:center;gap:5px;padding:5px 9px}.ointo-tools{flex:none;gap:6px}.ointo-search{flex:1 1 240px;max-width:400px}.ointo-tools button,.ointo-pagination button{padding:4px 8px}.ointo-spacer{flex:1}.ointo-table{flex:1 1 auto;min-height:0;max-height:100%;border:1px solid var(--work-line);border-radius:7px;overscroll-behavior:contain}.ointo-table th{position:sticky;top:0;z-index:1;background:var(--work-panel)}.ointo-table th,.ointo-table td{padding:5px 9px;font-size:13px;vertical-align:middle;overflow-wrap:anywhere}.ointo-table td small{display:block}.ointo-table td button{padding:3px 7px}.ointo-code{white-space:nowrap}.ointo-pagination{flex:none}.ointo-form{gap:8px}.ointo-form fieldset{gap:10px}
</style>
