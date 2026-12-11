<script setup lang="ts">
import RrdRelations from './Relations.vue';
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { dictionaryKinds, normalizeDictionaryText, type DictionaryKind, type DictionaryRow } from '~~/shared/lab-reviewed-documents/dictionaries';
import { REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE as RESOURCE } from '~~/shared/lab-reviewed-documents/catalog';
const labels:Record<DictionaryKind,string>={contracts:'Договоры',counterparties:'Контрагенты',layers:'Слои / конструктивы',types:'Коды документов'};
const relationsMode=ref(false);
const suggestions=ref<{id:number;label:string;isActive:boolean}[]>([]),similarChecked=ref(''),similarLimited=ref(false);
const endpoint='/api/lab/reviewed-documents/dictionaries';
const kind=ref<DictionaryKind>('contracts'),rows=ref<DictionaryRow[]>([]), total=ref(0), page=ref(1),pageSize=ref(25),search=ref('');
const loading=ref(false), saving=ref(false), error=ref(''), notice=ref(''), canCreate=ref(false),canUpdate=ref(false);
const blank=()=>({id:undefined as number|undefined,name:'',number:'',title:'',code:'',isActive:true,isSupplier:false,isContractor:false,manufacturerId:null as number|null});
const form=ref(blank()), editing=ref(false), linkContract=ref<DictionaryRow|null>(null), linked=ref<{objectId:number;object:{id:number;name:string;deletedAt:string|null}}[]>([]),linkPage=ref(1),linkTotal=ref(0);
const formSignature=computed(()=>JSON.stringify({kind:kind.value,...form.value}));
const similarityReady=computed(()=>similarChecked.value===formSignature.value);
const chosenManufacturerName=ref('');
const lookupKind=computed(()=>linkContract.value?'objects':'manufacturers'),lookupSearch=ref(''),options=ref<{id:number;name:string}[]>([]),lookupTotal=ref(0),choice=ref<number|null>(null);
const totalPages=computed(()=>Math.max(1,Math.ceil(total.value/pageSize.value)));
let generation=0,lookupGeneration=0,linkGeneration=0;
let searchTimer:ReturnType<typeof setTimeout>|undefined,lookupTimer:ReturnType<typeof setTimeout>|undefined;
const msg=(e:unknown)=>{const x=e as {data?:{message?:string;data?:{message?:string}};message?:string};return x?.data?.data?.message||x?.data?.message||x?.message||'Операция не выполнена.'};
async function load(){const g=++generation;loading.value=true;error.value='';try{const r=await $fetch<{rows:DictionaryRow[];total:number}>(endpoint,{query:{kind:kind.value,search:search.value,page:page.value,pageSize:pageSize.value},retry:0});if(g!==generation)return;total.value=r.total;if(page.value>totalPages.value){page.value=totalPages.value;return;}rows.value=r.rows;}catch(e){if(g===generation){rows.value=[];error.value=msg(e);}}finally{if(g===generation)loading.value=false;}}
function reset(){suggestions.value=[];similarChecked.value='';similarLimited.value=false;chosenManufacturerName.value='';clearTimeout(lookupTimer);editing.value=false;form.value=blank();choice.value=null;lookupSearch.value='';options.value=[];lookupTotal.value=0;lookupGeneration++;}
function open(row?:DictionaryRow){linkGeneration++;linkContract.value=null;reset();editing.value=true;if(row)form.value={...blank(),...row,title:row.title??'',manufacturerId:row.manufacturerId??null};}
const preview=computed(()=>{try{const values=kind.value==='contracts'?['number','title'] as const:kind.value==='types'?['name','code'] as const:['name'] as const;const normalized={...form.value};for(const key of values)normalized[key]=normalizeDictionaryText(normalized[key]);return {normalized,changed:values.some(k=>normalized[k]!==form.value[k]),error:''};}catch(e){return {normalized:null,changed:false,error:msg(e)};}});
async function save(){
  if(saving.value||!preview.value.normalized||preview.value.changed)return;
  saving.value=true;error.value='';notice.value='';
  try{
    const data={...form.value,kind:kind.value},signature=formSignature.value;
    if(!similarityReady.value){
      const value=data.kind==='contracts'?data.number:data.name;
      const result=await $fetch<{rows:typeof suggestions.value;limited:boolean}>('/api/lab/reviewed-documents/similar',{query:{kind:data.kind,value,...(data.id?{id:data.id}:{})},retry:0});
      if(signature!==formSignature.value)return;
      suggestions.value=result.rows;similarLimited.value=result.limited;similarChecked.value=signature;
      if(result.rows.length||result.limited)return;
    }
    await $fetch(endpoint,{method:'POST',headers:{'x-space-rrd':'1'},body:data,retry:0});reset();notice.value='Сохранено.';await load();
  }catch(e){error.value=msg(e);}finally{saving.value=false;}
}
async function findOptions(){if(!linkContract.value&&!(editing.value&&kind.value==='counterparties'))return;const g=++lookupGeneration;try{const r=await $fetch<{rows:{id:number;name:string}[];total:number}>(endpoint,{query:{kind:lookupKind.value,search:lookupSearch.value,pageSize:50},retry:0});if(g===lookupGeneration){options.value=r.rows;lookupTotal.value=r.total;}}catch(e){if(g===lookupGeneration)error.value=msg(e);}}
async function loadLinks(){const contract=linkContract.value;if(!contract)return;const g=++linkGeneration;try{const r=await $fetch<{rows:typeof linked.value;total:number}>(endpoint,{query:{kind:'contractObjects',contractId:contract.id,page:linkPage.value,pageSize:25},retry:0});if(g===linkGeneration){linked.value=r.rows;linkTotal.value=r.total;if(linkPage.value>Math.max(1,Math.ceil(r.total/25)))linkPage.value=Math.max(1,Math.ceil(r.total/25));}}catch(e){if(g===linkGeneration)error.value=msg(e);}}
function openLinks(row:DictionaryRow){reset();linkContract.value=row;linkPage.value=1;linked.value=[];linkTotal.value=0;void loadLinks();}
async function changeLink(objectId:number,link:boolean){if(!linkContract.value||saving.value)return;saving.value=true;error.value='';notice.value='';try{await $fetch(endpoint,{method:'POST',headers:{'x-space-rrd':'1'},body:{kind:'contractObjects',contractId:linkContract.value.id,objectId,link},retry:0});choice.value=null;notice.value=link?'Связь добавлена.':'Связь удалена.';await loadLinks();}catch(e){error.value=msg(e);}finally{saving.value=false;}}
watch(kind,()=>{reset();linkContract.value=null;linkGeneration++;page.value=1;search.value='';notice.value='';void load();});
watch([page,pageSize],()=>void load());watch(pageSize,()=>{page.value=1;},{flush:'sync'});
watch(search,()=>{clearTimeout(searchTimer);generation++;loading.value=true;searchTimer=setTimeout(()=>{if(page.value!==1)page.value=1;else void load();},250);});
watch(lookupSearch,()=>{clearTimeout(lookupTimer);lookupGeneration++;choice.value=null;options.value=[];if((editing.value&&kind.value==='counterparties'||linkContract.value)&&lookupSearch.value.trim())lookupTimer=setTimeout(()=>void findOptions(),300);});
watch(linkPage,()=>void loadLinks());
onMounted(async()=>{try{const check=(action:string)=> $fetch<{allowed:boolean}>('/api/access/check',{query:{resource:RESOURCE,action}});const [c,u]=await Promise.all([check('CREATE'),check('UPDATE')]);canCreate.value=c.allowed;canUpdate.value=u.allowed;}catch(e){error.value=msg(e);}await load();});
onBeforeUnmount(()=>{generation++;lookupGeneration++;linkGeneration++;clearTimeout(searchTimer);clearTimeout(lookupTimer);});
</script>
<template>
<section class="rrd-dictionaries">
  <header class="flex flex-wrap items-center justify-between gap-2"><h1 class="font-semibold text-lg">Справочники РРД</h1><UButton v-if="canCreate&&!relationsMode" icon="lucide:plus" :disabled="saving" @click="open()">Добавить</UButton></header>
  <div class="flex flex-wrap gap-2"><UButton :variant="relationsMode?'outline':'solid'" :disabled="saving" @click="relationsMode=false">Основные справочники</UButton><UButton :variant="relationsMode?'solid':'outline'" :disabled="saving" @click="relationsMode=true">Связи справочников</UButton></div>
  <RrdRelations v-if="relationsMode" :can-update="canUpdate" />
  <template v-else>
  <div class="flex flex-wrap gap-2"><UButton v-for="k in dictionaryKinds" :key="k" :variant="kind===k?'solid':'outline'" :color="kind===k?'primary':'neutral'" :disabled="saving" @click="kind=k">{{ labels[k] }}</UButton></div>
  <p v-if="error" role="alert" class="text-error text-sm">{{ error }}</p><p v-if="notice" role="status" class="text-success text-sm">{{ notice }}</p>
  <form v-if="editing" class="dict-form" @submit.prevent="save">
    <h2 class="font-medium">{{ form.id?'Редактирование':'Новая запись' }}</h2>
    <div class="flex flex-wrap gap-2">
      <label v-if="kind==='contracts'">Номер договора <input v-model="form.number" required maxlength="255" /></label>
      <label v-if="kind==='contracts'" class="grow">Наименование <input v-model="form.title" maxlength="1000" /></label>
      <label v-if="kind==='types'">Код <input v-model="form.code" :readonly="!!form.id" required maxlength="40" /></label>
      <label v-if="kind!=='contracts'" class="grow">Название <input v-model="form.name" required maxlength="1000" /></label>
    </div>
    <div class="flex flex-wrap gap-3 items-center"><label><input v-model="form.isActive" type="checkbox" /> Активен</label><template v-if="kind==='counterparties'"><label><input v-model="form.isSupplier" type="checkbox" /> Поставщик смеси</label><label><input v-model="form.isContractor" type="checkbox" /> Подрядчик</label></template></div>
    <div v-if="kind==='counterparties'" class="flex flex-wrap items-end gap-2"><label>Связанный производитель: {{ chosenManufacturerName || (form.manufacturerId ? 'ID '+form.manufacturerId : 'не указан') }}<input v-model="lookupSearch" placeholder="Поиск в общем справочнике" /></label><label>Результаты <select v-model="choice"><option :value="null">Выберите</option><option v-for="o in options" :key="o.id" :value="o.id">{{ o.name }}</option></select></label><UButton type="button" :disabled="choice===null" @click="form.manufacturerId=choice;chosenManufacturerName=options.find(o=>o.id===choice)?.name||''">Связать</UButton><UButton type="button" color="neutral" variant="outline" @click="form.manufacturerId=null;chosenManufacturerName=''">Снять связь</UButton><span v-if="lookupTotal>50" class="text-sm">Уточните поиск</span></div>
    <p v-if="preview.error" class="text-error text-sm">{{ preview.error }}</p>
    <div v-if="preview.changed && preview.normalized" class="text-sm">Нормализованное значение: {{ preview.normalized.number || preview.normalized.name }} {{ preview.normalized.title || '' }} {{ kind==='types'?preview.normalized.code:'' }} <UButton type="button" size="xs" @click="form=preview.normalized!">Подтвердить</UButton></div>
    <div v-if="similarityReady&&(suggestions.length||similarLimited)" class="border border-default rounded p-2 text-sm" role="status"><p class="font-medium">Проверьте похожие позиции перед сохранением</p><div v-for="row in suggestions" :key="row.id">{{ row.label }}{{ row.isActive?'':' (неактивна)' }}</div><p v-if="similarLimited">Проверка ограничена первыми 500 кандидатами. Уточните поиск при необходимости.</p><p>Если это другая позиция, подтвердите сохранение. Существующие записи не объединяются.</p></div>
    <div class="flex gap-2"><UButton type="submit" :loading="saving" :disabled="saving||!!preview.error||preview.changed">{{ similarityReady&&(suggestions.length||similarLimited)?'Сохранить как отдельную запись':'Сохранить' }}</UButton><UButton type="button" color="neutral" variant="outline" :disabled="saving" @click="reset">Отмена</UButton></div>
  </form>
  <section v-if="linkContract" class="dict-form">
    <div class="flex justify-between gap-2"><h2 class="font-medium">Объекты договора {{ linkContract.number }}</h2><UButton color="neutral" variant="ghost" :disabled="saving" @click="linkContract=null;linkGeneration++;reset()">Закрыть</UButton></div>
    <div v-if="canUpdate && linkContract.isActive" class="flex flex-wrap items-end gap-2"><label>Поиск объекта <input v-model="lookupSearch" placeholder="Введите название" /></label><label>Объект <select v-model="choice"><option :value="null">Выберите</option><option v-for="o in options" :key="o.id" :value="o.id">{{ o.name }}</option></select></label><UButton :disabled="choice===null||saving" @click="changeLink(choice!,true)">Добавить связь</UButton><span v-if="lookupTotal>50">Уточните поиск</span></div>
    <div class="max-h-36 overflow-auto"><div v-for="l in linked" :key="l.objectId" class="flex justify-between gap-2 border-b border-default py-1"><span>{{ l.object.name }}{{ l.object.deletedAt?' (архив)':'' }}</span><UButton v-if="canUpdate" color="neutral" variant="ghost" size="xs" :disabled="saving" @click="changeLink(l.objectId,false)">Отвязать</UButton></div><p v-if="!linked.length">Нет связанных объектов</p></div>
    <div class="flex items-center gap-2"><UButton size="xs" :disabled="linkPage<=1" @click="linkPage--">Назад</UButton><span>{{ linkPage }} / {{ Math.max(1,Math.ceil(linkTotal/25)) }}</span><UButton size="xs" :disabled="linkPage*25>=linkTotal" @click="linkPage++">Вперёд</UButton></div>
  </section>
  <label class="flex items-center gap-2">Поиск <input v-model="search" class="grow" placeholder="По номеру или названию" /></label>
  <div class="dict-scroll"><p v-if="loading" class="p-3">Загрузка…</p><table v-else class="w-full text-sm"><thead><tr><th v-if="kind==='types'">Код</th><th>{{ kind==='contracts'?'Договор':'Название' }}</th><th v-if="kind==='counterparties'">Роли</th><th>Состояние</th><th>Действия</th></tr></thead><tbody><tr v-for="row in rows" :key="row.id"><td v-if="kind==='types'">{{ row.code }}</td><td>{{ row.number||row.name }}<span v-if="row.title"> — {{ row.title }}</span></td><td v-if="kind==='counterparties'">{{ [row.isSupplier?'Поставщик':null,row.isContractor?'Подрядчик':null].filter(Boolean).join(', ') }}</td><td>{{ row.isActive?'Активен':'Неактивен' }}</td><td><div class="flex gap-1"><UButton v-if="canUpdate" size="xs" color="neutral" variant="ghost" icon="lucide:pencil" :disabled="saving" @click="open(row)">Изменить</UButton><UButton v-if="kind==='contracts'" size="xs" color="neutral" variant="ghost" :disabled="saving" @click="openLinks(row)">Объекты</UButton></div></td></tr></tbody></table><p v-if="!loading&&!rows.length" class="p-3">Записей не найдено.</p></div>
  <footer class="flex flex-wrap items-center justify-between gap-2"><span>Всего: {{ total }}</span><label>На странице <select v-model.number="pageSize"><option v-for="n in [10,25,50]" :key="n" :value="n">{{ n }}</option></select></label><div class="flex items-center gap-2"><UButton size="sm" :disabled="page<=1||loading" @click="page--">Назад</UButton><span>{{ page }} / {{ totalPages }}</span><UButton size="sm" :disabled="page>=totalPages||loading" @click="page++">Вперёд</UButton></div></footer>
  </template>
</section>
</template>
<style scoped>
.rrd-dictionaries{height:100%;min-height:0;min-width:0;display:flex;flex-direction:column;gap:8px;padding:8px;color:var(--space-erg-text,var(--ui-text));background:var(--space-erg-panel,var(--ui-bg));overflow:auto;font-size:13px}.dict-form{flex:none;display:flex;flex-direction:column;gap:8px;padding:8px;border:1px solid var(--space-erg-line,var(--ui-border));border-radius:6px;background:var(--space-erg-raised,var(--ui-bg-elevated))}.rrd-dictionaries input:not([type=checkbox]),.rrd-dictionaries select{display:block;padding:5px 8px;border:1px solid var(--space-erg-line,var(--ui-border));border-radius:5px;background:var(--space-erg-panel,var(--ui-bg));color:inherit;max-width:100%}.dict-scroll{flex:1;min-height:100px;overflow:auto;border:1px solid var(--space-erg-line,var(--ui-border));border-radius:6px}.dict-scroll th,.dict-scroll td{text-align:left;padding:6px 10px;border-bottom:1px solid var(--space-erg-line,var(--ui-border))}.dict-scroll th{position:sticky;top:0;background:var(--space-erg-raised,var(--ui-bg-elevated));z-index:1}.rrd-dictionaries footer{flex:none}
</style>
