<script setup lang="ts">
import {useReviewFeedback} from './reviewFeedback'
const {errors,notices}=useReviewFeedback()
import ReviewSelect from './ReviewSelect.vue'
import HandbookExport from '../HandbookExport.vue'
import ObjectCard from './ObjectCard.vue';
import HandbookSlidePanel from '../HandbookSlidePanel.vue';
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { organizationLabel, normalizeDictionaryText, type DictionaryKind, type DictionaryRow } from '~~/shared/lab-reviewed-documents/dictionaries';
import { REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE as RESOURCE } from '~~/shared/lab-reviewed-documents/catalog';
const labels:Record<DictionaryKind,string>={contracts:'Договоры',counterparties:'Организации',layers:'Слои / конструктивы',types:'Коды документов'};
const props=defineProps<{section:DictionaryKind|'relations'}>();
const relationsMode=computed(()=>props.section==='relations');
const title=computed(()=>relationsMode.value?'Карточки объектов РРД':labels[kind.value]);
const permissionsReady=ref(false);
let alive=true;
const suggestions=ref<{id:number;label:string;isActive:boolean}[]>([]),similarChecked=ref(''),similarLimited=ref(false);
const endpoint='/api/lab/reviewed-documents/dictionaries';
const kind=computed<DictionaryKind>(()=>props.section==='relations'?'contracts':props.section),rows=ref<DictionaryRow[]>([]), total=ref(0), page=ref(1),pageSize=ref(25),search=ref('');
const loading=ref(false), saving=ref(false), error=ref(''), notice=ref(''), canCreate=ref(false),canUpdate=ref(false);
const blank=()=>({id:undefined as number|undefined,name:'',number:'',title:'',code:'',isActive:true,isSupplier:false,isContractor:false,isManufacturer:false,manufacturerId:null as number|null});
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
const preview=computed(()=>{try{const values=kind.value==='contracts'?['number','title'] as const:kind.value==='types'?['name','code'] as const:['name'] as const;const normalized={...form.value};for(const key of values)normalized[key]=kind.value==='counterparties'?organizationLabel(normalized[key]):normalizeDictionaryText(normalized[key]);return {normalized,changed:values.some(k=>normalized[k]!==form.value[k]),error:''};}catch(e){return {normalized:null,changed:false,error:msg(e)};}});
async function save(){
  if(saving.value||!preview.value.normalized||preview.value.changed)return;
  saving.value=true;error.value='';notice.value='';
  try{
    const data={...form.value,kind:kind.value},signature=formSignature.value;
    if(!similarityReady.value){
      const value=data.kind==='contracts'?data.number:data.name;
      const result=await $fetch<{rows:typeof suggestions.value;limited:boolean}>('/api/lab/reviewed-documents/similar',{query:{kind:data.kind,value,...(data.id?{id:data.id}:{})},retry:0});
      if(!alive||signature!==formSignature.value)return;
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
watch([page,pageSize],()=>void load());watch(pageSize,()=>{page.value=1;},{flush:'sync'});
watch(search,()=>{clearTimeout(searchTimer);generation++;loading.value=true;searchTimer=setTimeout(()=>{if(page.value!==1)page.value=1;else void load();},250);});
watch(lookupSearch,()=>{clearTimeout(lookupTimer);lookupGeneration++;choice.value=null;options.value=[];if((editing.value&&kind.value==='counterparties'||linkContract.value)&&lookupSearch.value.trim())lookupTimer=setTimeout(()=>void findOptions(),300);});
watch(linkPage,()=>void loadLinks());
onMounted(async()=>{try{const check=(action:string)=> $fetch<{allowed:boolean}>('/api/access/check',{query:{resource:RESOURCE,action}});const [c,u]=await Promise.all([check('CREATE'),check('UPDATE')]);canCreate.value=c.allowed;canUpdate.value=u.allowed;}catch(e){error.value=msg(e);}if(!alive)return;permissionsReady.value=true;if(!relationsMode.value)await load();});
onBeforeUnmount(()=>{alive=false;generation++;lookupGeneration++;linkGeneration++;clearTimeout(searchTimer);clearTimeout(lookupTimer);});

errors(()=>error.value)
notices(()=>notice.value)
</script>
<template>
  <section class="rrd-dictionaries">
    <header class="dict-header">
      <h1 class="grow text-2xl font-bold">{{ title }}</h1>
      <HandbookExport v-if="!relationsMode" :kind="kind" />
      <UButton v-if="canCreate&&!relationsMode&&!editing&&!linkContract" type="button" color="success" size="sm" icon="lucide:plus" :disabled="saving" :aria-expanded="editing" @click="open()">Добавить</UButton>
    </header>
    <p v-if="error" role="alert" class="text-error text-sm">{{ error }}</p>
    <p v-if="notice" role="status" class="text-success text-sm">{{ notice }}</p>
    <template v-if="relationsMode">
      <ObjectCard v-if="permissionsReady" />
      <p v-else role="status" class="text-sm">Проверка прав доступа…</p>
    </template>
    <template v-else>
      <HandbookSlidePanel :open="editing">
        <form class="dict-form" @submit.prevent="save">
          <fieldset :disabled="saving" class="dict-fields">
            <h2 class="font-medium">{{ form.id?'Редактирование':'Новая запись' }}</h2>
            <div class="dict-primary-fields" :class="{'dict-contract-fields':kind==='contracts','dict-type-fields':kind==='types'}">
              <label v-if="kind==='contracts'">Номер договора <span class="text-error">*</span><input v-model="form.number" required maxlength="255" placeholder="Введите номер договора" /></label>
              <label v-if="kind==='contracts'">Наименование<input v-model="form.title" maxlength="1000" placeholder="Введите наименование договора" /></label>
              <label v-if="kind==='types'">Код <span class="text-error">*</span><input v-model="form.code" :readonly="!!form.id" required maxlength="40" placeholder="Код документа" /></label>
              <label v-if="kind!=='contracts'">Название <span class="text-error">*</span><input v-model="form.name" required maxlength="1000" placeholder="Введите название" /></label>
            </div>
            <div class="dict-flags">
              <label><input v-model="form.isActive" type="checkbox" /> Активен</label>
              <template v-if="kind==='counterparties'"><label><input v-model="form.isSupplier" type="checkbox" /> Поставщик смеси</label><label><input v-model="form.isContractor" type="checkbox" /> Подрядчик</label><label><input v-model="form.isManufacturer" :disabled="!!form.manufacturerId" type="checkbox" /> Производитель материала</label></template>
            </div>
            <template v-if="kind==='counterparties'">
              <p class="dict-current-link">Соответствие во входном контроле (необязательно) — <strong>{{ chosenManufacturerName || (form.manufacturerId ? 'ID '+form.manufacturerId : 'не указан') }}</strong></p>
              <div class="dict-lookup">
                <label>Поиск производителя<input v-model="lookupSearch" placeholder="Поиск в общем справочнике" /></label>
                <label>Результаты<ReviewSelect v-model="choice" label="Производитель" :items="[{value:null,label:'Выберите производителя'},...options.map(o=>({value:o.id,label:o.name}))]"/></label>
                <div class="dict-actions"><UButton type="button" size="sm" :disabled="choice===null" @click="form.isManufacturer=true;form.manufacturerId=choice;chosenManufacturerName=options.find(o=>o.id===choice)?.name||''">Связать</UButton><UButton type="button" size="sm" color="neutral" variant="outline" :disabled="form.manufacturerId===null" @click="form.manufacturerId=null;chosenManufacturerName=''">Снять связь</UButton></div>
              </div>
              <p v-if="lookupTotal>50" class="text-sm text-muted">Уточните поиск</p>
            </template>
            <p v-if="preview.error" class="text-error text-sm">{{ preview.error }}</p>
            <div v-if="preview.changed && preview.normalized" class="text-sm break-words">Нормализованное значение: {{ preview.normalized.number || preview.normalized.name }} {{ preview.normalized.title || '' }} {{ kind==='types'?preview.normalized.code:'' }} <UButton type="button" size="xs" @click="form=preview.normalized!">Подтвердить</UButton></div>
            <div v-if="similarityReady&&(suggestions.length||similarLimited)" class="border border-default rounded p-2 text-sm" role="status"><p class="font-medium">Проверьте похожие позиции перед сохранением</p><div v-for="row in suggestions" :key="row.id">{{ row.label }}{{ row.isActive?'':' (неактивна)' }}</div><p v-if="similarLimited">Проверка ограничена первыми 500 кандидатами. Уточните поиск при необходимости.</p><p>Если это другая позиция, подтвердите сохранение. Существующие записи не объединяются.</p></div>
          </fieldset>
          <div class="dict-actions"><UButton type="submit" color="success" size="sm" :loading="saving" :disabled="saving||!!preview.error||preview.changed">{{ similarityReady&&(suggestions.length||similarLimited)?'Сохранить как отдельную запись':'Сохранить' }}</UButton><UButton type="button" color="neutral" size="sm" variant="outline" :disabled="saving" @click="reset">Отмена</UButton></div>
        </form>
      </HandbookSlidePanel>
      <HandbookSlidePanel :open="!!linkContract">
        <section v-if="linkContract" class="dict-form">
          <div class="dict-header"><h2 class="font-medium break-words min-w-0">Объекты договора {{ linkContract.number }}</h2><UButton color="neutral" variant="ghost" size="sm" :disabled="saving" @click="linkContract=null;linkGeneration++;reset()">Закрыть</UButton></div>
          <div v-if="canUpdate && linkContract.isActive" class="dict-lookup">
            <label>Поиск объекта<input v-model="lookupSearch" placeholder="Введите название" :disabled="saving" /></label>
            <label>Объект<ReviewSelect v-model="choice" label="Объект" :disabled="saving" :items="[{value:null,label:'Выберите объект'},...options.map(o=>({value:o.id,label:o.name}))]"/></label>
            <div class="dict-actions"><UButton size="sm" :disabled="choice===null||saving" @click="changeLink(choice!,true)">Добавить связь</UButton></div>
          </div>
          <p v-if="lookupTotal>50" class="text-sm text-muted">Уточните поиск</p>
          <div class="max-h-36 overflow-auto"><div v-for="l in linked" :key="l.objectId" class="flex justify-between gap-2 border-b border-default py-1"><span class="min-w-0 break-words">{{ l.object.name }}{{ l.object.deletedAt?' (архив)':'' }}</span><UButton v-if="canUpdate" color="neutral" variant="ghost" size="xs" :disabled="saving" @click="changeLink(l.objectId,false)">Отвязать</UButton></div><p v-if="!linked.length">Нет связанных объектов</p></div>
          <div class="flex items-center gap-2"><UButton size="xs" :disabled="linkPage<=1||saving" @click="linkPage--">Назад</UButton><span>{{ linkPage }} / {{ Math.max(1,Math.ceil(linkTotal/25)) }}</span><UButton size="xs" :disabled="linkPage*25>=linkTotal||saving" @click="linkPage++">Вперёд</UButton></div>
        </section>
      </HandbookSlidePanel>
      <label class="dict-search"><Icon name="lucide:search" class="dict-search-icon" /><input v-model="search" aria-label="Поиск по справочнику" :placeholder="kind==='contracts'?'Поиск по номеру или наименованию…':'Поиск по справочнику…'" /></label>
      <div class="dict-scroll">
        <p v-if="loading" class="p-3">Загрузка…</p>
        <table v-else class="w-full text-sm">
          <thead><tr><th v-if="kind==='types'">Код</th><th>{{ kind==='contracts'?'Договор':'Название' }}</th><th v-if="kind==='counterparties'">Роли</th><th>Состояние</th><th>Действия</th></tr></thead>
          <tbody><tr v-for="row in rows" :key="row.id"><td v-if="kind==='types'">{{ row.code }}</td><td class="dict-name">{{ row.number||row.name }}<span v-if="row.title"> — {{ row.title }}</span></td><td v-if="kind==='counterparties'">{{ [row.isSupplier?'Поставщик':null,row.isContractor?'Подрядчик':null,row.isManufacturer?'Производитель':null].filter(Boolean).join(', ') }}</td><td>{{ row.isActive?'Активен':'Неактивен' }}</td><td><div class="flex flex-wrap gap-1"><UButton v-if="canUpdate" size="xs" color="neutral" variant="ghost" icon="lucide:pencil" :disabled="saving" @click="open(row)">Изменить</UButton><UButton v-if="kind==='contracts'" size="xs" color="neutral" variant="ghost" :disabled="saving" @click="openLinks(row)">Объекты</UButton></div></td></tr></tbody>
        </table>
        <p v-if="!loading&&!rows.length" class="p-3 text-muted">Записей не найдено.</p>
      </div>
      <footer class="flex flex-wrap items-center justify-between gap-2"><span>Всего: {{ total }}</span><label>На странице <ReviewSelect v-model="pageSize" label="Строк на странице" :items="[10,25,50].map(n=>({value:n,label:String(n)}))" /></label><div class="flex items-center gap-2"><UButton size="sm" :disabled="page<=1||loading" @click="page--">Назад</UButton><span>{{ page }} / {{ totalPages }}</span><UButton size="sm" :disabled="page>=totalPages||loading" @click="page++">Вперёд</UButton></div></footer>
    </template>
  </section>
</template>

<style scoped>
.rrd-dictionaries {
  height: 100%; min-height: 0; min-width: 0;
  display: flex; flex-direction: column; gap: 6px; padding: 8px 12px;
  color: var(--space-erg-text,var(--ui-text)); background: var(--space-erg-panel,var(--ui-bg));
  overflow: auto; font-size: 13px;
}
.dict-header { display: flex; flex: none; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px; }
.dict-form { display:flex; flex-direction:column; gap:6px; padding:8px; border:1px solid var(--space-erg-line,var(--ui-border)); border-radius:6px; background:var(--space-erg-raised,var(--ui-bg-elevated)); }
.dict-fields { display:flex; flex-direction:column; gap:6px; min-width:0; margin:0; padding:0; border:0; }
.dict-primary-fields, .dict-lookup { display:grid; gap:8px; min-width:0; grid-template-columns:minmax(0,1fr); align-items:end; }
.dict-contract-fields { grid-template-columns:minmax(0,2fr) minmax(0,3fr); }
.dict-type-fields { grid-template-columns:minmax(0,1fr) minmax(0,4fr); }
.dict-lookup { grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto; }
.dict-primary-fields label, .dict-lookup label { display:block; min-width:0; font-weight:500; }
.rrd-dictionaries input:not([type=checkbox]), .rrd-dictionaries select { display:block; min-width:0; padding:5px 8px; border:1px solid var(--space-erg-line,var(--ui-border)); border-radius:5px; background:var(--space-erg-panel,var(--ui-bg)); color:inherit; max-width:100%; }
.dict-primary-fields input, .dict-lookup input, .dict-lookup select { width:100%; margin-top:3px; }
.dict-flags, .dict-actions { display:flex; flex-wrap:wrap; align-items:center; gap:6px 14px; }
.dict-flags label { display:flex; align-items:center; gap:5px; }
.dict-flags input { flex:none; }
.dict-current-link { overflow-wrap:anywhere; }
.dict-search { position:relative; flex:none; min-width:0; }
.dict-search input { width:100%; padding-left:30px!important; }
.dict-search-icon { position:absolute; left:9px; top:50%; transform:translateY(-50%); color:var(--space-erg-muted,var(--ui-text-muted)); pointer-events:none; }
.dict-scroll { flex:1; min-height:80px; min-width:0; overflow:auto; border:1px solid var(--space-erg-line,var(--ui-border)); border-radius:6px; }
.dict-scroll th,.dict-scroll td { text-align:left; padding:5px 10px; border-bottom:1px solid var(--space-erg-line,var(--ui-border)); }
.dict-scroll th { position:sticky; top:0; background:var(--space-erg-raised,var(--ui-bg-elevated)); z-index:1; font-size:12px; text-transform:uppercase; font-weight:500; }
.dict-name { overflow-wrap:anywhere; font-weight:500; }
.rrd-dictionaries footer { flex:none; }
.rrd-dictionaries footer label { display:flex; align-items:center; gap:6px; }
@media (max-width: 1150px) {
  .dict-lookup { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .dict-lookup .dict-actions { grid-column:1/-1; }
}
@media (max-width: 720px) {
  .dict-primary-fields,.dict-lookup { grid-template-columns:minmax(0,1fr); }
}
</style>
