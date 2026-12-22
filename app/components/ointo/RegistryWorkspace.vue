<script setup lang="ts">
import { useId, computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import Modal from '../work/Modal.vue';
import TripDateInput from '../diagnostic/trips/TripDateInput.vue';
import { tripDay } from '~~/shared/utils/diagnostic-trips';
import ReferencePicker from './ReferencePicker.vue';
import MetrologyPanel from './MetrologyPanel.vue'
import DueBadge from './DueBadge.vue'
import { moscowDay } from '~~/shared/ointo-metrology'
import AssetAttachments from './AssetAttachments.vue';
import type { AttachmentKind } from '~~/shared/ointo-attachments.mjs';
import { OINTO_REGISTRY_RESOURCE, REGISTRY_PAGE_SIZE, emptyAssignment, displayRegistryDate, type AssignmentInput, type AccountingInput, type AccountingChoice, type RegistryRow, type RegistryPage, type RegistrySort, type RegistryRefKind } from '~~/shared/ointo-registry';

const props=defineProps<{cardOnly?:boolean}>()
const emit=defineEmits<{changed:[]}>()
const focusSchedule=ref<number>()
async function openSchedule(assetId:number,scheduleId?:number){
  if(opening.value||editor.value)return
  focusSchedule.value=scheduleId
  error.value=''
  await open({id:assetId},true)
  if(!editor.value)throw new Error(error.value||'Не удалось открыть карточку.')
}
async function openAsset(assetId:number){
  if(opening.value||editor.value)return
  error.value=''
  focusSchedule.value=undefined
  await open({id:assetId})
  if(!editor.value)throw new Error(error.value||'Не удалось открыть карточку.')
}
defineExpose({openSchedule,openAsset})
const registryFormId=useId()
const cardTabs=ref<HTMLElement>()
const metroPanel=ref<InstanceType<typeof MetrologyPanel>|null>(null)
const metroEditing=ref(false),metroSaving=ref(false),today=ref(moscowDay())
let clock:ReturnType<typeof setInterval>|undefined
onMounted(()=>{if(props.cardOnly)return;clock=setInterval(()=>{const d=moscowDay();if(d!==today.value){today.value=d;void load()}},60000)})
onBeforeUnmount(()=>clearInterval(clock))
const rows=ref<RegistryRow[]>([]),q=ref(''),page=ref(1),total=ref(0),sort=ref<RegistrySort>('name'),direction=ref<'asc'|'desc'>('asc'),mode=ref<'table'|'tree'>('table');
const accountingFilter=ref('all'),compositionFilter=ref('all');
const trail=ref<{id:number;name:string}[]>([]), parentId=computed(()=>trail.value[trail.value.length-1]?.id??null);
const busy=ref(false),error=ref(''),notice=ref(''),canCreate=ref(false),canUpdate=ref(false),opening=ref(false),editor=ref(false),saving=ref(false),formError=ref('');
const current=ref<RegistryRow|null>(null),cardTab=ref<'main'|'assignment'|'composition'|'documents'|'photos'|'metrology'>('main');
watch([editor,cardTab],()=>{
  if(editor.value)cardTabs.value?.querySelector('[aria-pressed="true"]')?.scrollIntoView({block:'nearest',inline:'nearest'})
},{flush:'post'})
const attachmentKind=computed<AttachmentKind|null>(()=>cardTab.value==='documents'?'DOCUMENT':cardTab.value==='photos'?'PHOTO':cardTab.value==='metrology'?'CERTIFICATE':null);
const form=ref({equipmentCode:'',catalogItemId:null as number|null,serialNumber:'',note:'',parentId:null as number|null,accountingId:null as number|null});
const dateText=ref('');
const accountMode=ref<'none'|'existing'|'new'>('none'),account=ref<AccountingInput>({inventoryNumber:'',initialCost:null,accountingDate:null,category:null,leased:null}),assign=ref<AssignmentInput>(emptyAssignment());
const pages=computed(()=>Math.max(1,Math.ceil(total.value/REGISTRY_PAGE_SIZE)));
const assignmentFields:{key:keyof AssignmentInput;kind:RegistryRefKind;label:string;name:keyof RegistryRow}[]=[
  {key:'molId',kind:'users',label:'Материально ответственное лицо',name:'molName'}, {key:'holderId',kind:'users',label:'Фактический владелец',name:'holderName'},
  {key:'orgDepartmentId',kind:'orgDepartments',label:'Подразделение учёта имущества',name:'orgDepartmentName'}, {key:'territoryId',kind:'territories',label:'Территория',name:'territoryName'}, {key:'departmentId',kind:'departments',label:'Подразделение Space (справочно)',name:'departmentName'},
  {key:'locationId',kind:'locations',label:'Место хранения',name:'locationName'}, {key:'statusId',kind:'statuses',label:'Статус',name:'statusName'},
];
const orgEditing=ref(false),orgDraft=ref({territoryId:null as number|null,orgDepartmentId:null as number|null,departmentId:null as number|null});
const orgFields=assignmentFields.filter(f=>['territoryId','orgDepartmentId','departmentId'].includes(f.key)) as {key:'territoryId'|'orgDepartmentId'|'departmentId';kind:RegistryRefKind;label:string;name:keyof RegistryRow}[];
function beginOrgEdit(){if(!current.value||saving.value||!canUpdate.value)return;const r=current.value;orgDraft.value={territoryId:r.territoryId,orgDepartmentId:r.orgDepartmentId,departmentId:r.departmentId};formError.value='';orgEditing.value=true;}
async function saveOrg(){const r=current.value;if(!r||saving.value||!canUpdate.value||!orgEditing.value)return;saving.value=true;formError.value='';try{const result=await $fetch<{data:RegistryRow}>(`/api/ointo/registry/${r.id}/organization`,{method:'PUT',body:{version:r.version,...orgDraft.value}});if(alive&&current.value?.id===r.id){current.value=result.data;orgEditing.value=false;notice.value='Организационная принадлежность сохранена.';await load();}}catch(e){if(alive)formError.value=message(e,'Не удалось сохранить организационную принадлежность.');}finally{saving.value=false;}}
let generation=0,openGeneration=0,timer:ReturnType<typeof setTimeout>|undefined,alive=true;
function message(e:unknown,fallback:string){const x=e as {data?:{data?:{message?:string};message?:string};statusMessage?:string};return x?.data?.data?.message||x?.data?.message||fallback;}
async function permissions(){try{const [c,u]=await Promise.all(['CREATE','UPDATE'].map(action=>$fetch<{allowed:boolean}>('/api/access/check',{query:{resource:OINTO_REGISTRY_RESOURCE,action}})));if(alive){canCreate.value=!!c?.allowed;canUpdate.value=!!u?.allowed;}}catch{if(alive){canCreate.value=false;canUpdate.value=false;}}}
async function load(){if(props.cardOnly){emit('changed');return}clearTimeout(timer);const g=++generation;busy.value=true;error.value='';try{
  const r=await $fetch<RegistryPage<RegistryRow>>('/api/ointo/registry',{query:{q:q.value,page:String(page.value),sort:sort.value,direction:direction.value,mode:mode.value,accountingFilter:accountingFilter.value,compositionFilter:compositionFilter.value,...(mode.value==='tree'&&parentId.value!==null?{parentId:String(parentId.value)}:{})}});
  if(g!==generation)return;total.value=r.total;if(page.value>Math.max(1,Math.ceil(r.total/r.pageSize))){page.value=Math.max(1,Math.ceil(r.total/r.pageSize));return;}rows.value=r.data;
}catch(e){if(g===generation){rows.value=[];total.value=0;error.value=message(e,'Не удалось загрузить реестр.');}}finally{if(g===generation)busy.value=false;}}
function schedule(){clearTimeout(timer);++generation;rows.value=[];busy.value=true;timer=setTimeout(load,180);}
watch([q,sort,direction,mode,parentId,accountingFilter,compositionFilter],()=>{page.value=1;schedule();});watch(page,schedule);
onMounted(()=>{void permissions();if(!props.cardOnly)void load();});onBeforeUnmount(()=>{alive=false;++generation;++openGeneration;clearTimeout(timer);});
function setMode(m:'table'|'tree'){mode.value=m;trail.value=[];q.value='';compositionFilter.value='all';accountingFilter.value='all';page.value=1;}
function descend(r:RegistryRow){if(!r.childrenCount)return;trail.value=[...trail.value,{id:r.id,name:r.name}];q.value='';accountingFilter.value='all';compositionFilter.value='all';page.value=1;}
function openComposition(r:RegistryRow){if(mode.value==='tree'){descend(r);return;}mode.value='tree';trail.value=[{id:r.id,name:r.name}];q.value='';accountingFilter.value='all';compositionFilter.value='all';page.value=1;}
function goLevel(n:number){trail.value=trail.value.slice(0,n);q.value='';page.value=1;}
function clearFilters(){q.value='';accountingFilter.value='all';compositionFilter.value='all';page.value=1;}
function toggleSort(s:RegistrySort){if(sort.value===s)direction.value=direction.value==='asc'?'desc':'asc';else{sort.value=s;direction.value='asc';}}
function init(row:RegistryRow|null){metroEditing.value=false;metroSaving.value=false;orgEditing.value=false;current.value=row;formError.value='';cardTab.value='main';form.value={equipmentCode:row?.equipmentCode||'',catalogItemId:row?.catalogItemId??null,serialNumber:row?.serialNumber||'',note:row?.note||'',parentId:row?.parentId??(row===null&&mode.value==='tree'?parentId.value:null),accountingId:row?.accountingAssetId??null};accountMode.value=row?.accountingAssetId?'existing':'none';account.value={inventoryNumber:row?.inventoryNumber||'',initialCost:row?.initialCost??null,accountingDate:row?.accountingDate??null,category:row?.category??null,leased:row?.leased??null};dateText.value=row?.accountingDate?.slice(0,10)||'';assign.value=emptyAssignment();editor.value=true;}
async function open(row:Pick<RegistryRow,'id'>|null,metro=false){if(saving.value||opening.value)return;const g=++openGeneration;if(row===null){if(canCreate.value)init(null);return;}opening.value=true;try{const r=await $fetch<{data:RegistryRow}>(`/api/ointo/registry/${row.id}`);if(g===openGeneration&&alive){init(r.data);if(metro)cardTab.value='metrology';}}catch(e){if(g===openGeneration)error.value=message(e,'Не удалось открыть карточку.');}finally{if(g===openGeneration)opening.value=false;}}
function close(){if(!saving.value&&!metroSaving.value&&!metroEditing.value)editor.value=false;}
async function save(){if((current.value&&cardTab.value==='assignment')||attachmentKind.value||saving.value||(!current.value&&!canCreate.value)||(current.value&&!canUpdate.value))return;if(!form.value.catalogItemId||!form.value.equipmentCode.trim()){formError.value='Введите код оборудования и выберите номенклатуру.';cardTab.value='main';return;}const id=current.value?.id;
  const common={catalogItemId:form.value.catalogItemId,serialNumber:form.value.serialNumber||null,note:form.value.note||null};
  let body:unknown;
  if(current.value)body={...common,version:current.value.version};else{
    if(accountMode.value==='existing'&&!form.value.accountingId){cardTab.value='main';formError.value='Выберите бухгалтерский объект.';return;}
    if(accountMode.value==='new'&&!account.value.inventoryNumber.trim()){cardTab.value='main';formError.value='Введите инвентарный номер.';return;}
    const d=dateText.value.trim();if(accountMode.value==='new'&&d&&!tripDay(d)){cardTab.value='main';formError.value='Укажите корректную дату (дд.мм.гггг, 1900–2200) или оставьте поле пустым.';return;}
    const accounting:AccountingChoice=accountMode.value==='existing'?{mode:'existing',id:form.value.accountingId!}:accountMode.value==='new'?{mode:'new',data:{...account.value,accountingDate:d||null,initialCost:account.value.initialCost||null}}:{mode:'none'};
    body={...common,equipmentCode:form.value.equipmentCode,accounting,parentId:form.value.parentId,assignment:form.value.parentId===null?assign.value:null};
  }
  saving.value=true;formError.value='';try{await $fetch(`/api/ointo/registry${id?`/${id}`:''}`,{method:id?'PUT':'POST',body});if(alive){editor.value=false;notice.value=id?'Характеристики сохранены.':'Оборудование зарегистрировано.';await load();}}catch(e){if(alive)formError.value=message(e,'Не удалось сохранить карточку.');}finally{saving.value=false;}
}
const writable=computed(()=>current.value?canUpdate.value:canCreate.value);
function readLabel(v:unknown){return v===null||v===undefined||v===''?'—':String(v);}
function cost(v:string|null){if(v===null)return '—';const [a,b]=v.split('.');return `${a.replace(/\B(?=(\d{3})+(?!\d))/g,' ')}${b?','+b:''} ₽`;}
</script>
<template>
  <section v-if="!cardOnly" class="ointo-registry" aria-label="Реестр оборудования">
    <div class="registry-tools work-actions">
      <input v-model="q" class="registry-search" type="search" maxlength="200" aria-label="Поиск оборудования" placeholder="Название, номер, код, сотрудник, дата…" />
      <select v-model="accountingFilter" aria-label="Бухгалтерский учёт"><option value="all">Все номера</option><option value="linked">С инв. номером</option><option value="none">Без инв. номера</option></select>
      <select v-model="compositionFilter" aria-label="Состав оборудования"><option value="all">Всё оборудование</option><option value="complex">Комплексы</option><option value="component">Компоненты</option><option value="standalone">Самостоятельное</option></select>
      <button type="button" title="Сбросить фильтры" :disabled="!q&&accountingFilter==='all'&&compositionFilter==='all'" @click="clearFilters"><Icon name="lucide:filter-x" /> Очистить</button>
      <div class="work-view-switch" aria-label="Вид реестра"><button type="button" :aria-pressed="mode==='table'" @click="setMode('table')"><Icon name="lucide:table" /> Таблица</button><button type="button" :aria-pressed="mode==='tree'" @click="setMode('tree')"><Icon name="lucide:network" /> Иерархия</button></div>
      <span class="registry-spacer"/><button type="button" title="Обновить" :disabled="busy" @click="load"><Icon name="lucide:refresh-cw" /></button><button v-if="canCreate" class="work-primary" type="button" :disabled="opening" @click="open(null)"><Icon name="lucide:plus" /> Добавить</button>
    </div>
    <div v-if="mode==='tree'" class="registry-breadcrumb work-actions"><button type="button" @click="goLevel(0)">Всё оборудование</button><template v-for="(r,i) in trail" :key="r.id"><Icon name="lucide:chevron-right" /><button type="button" @click="goLevel(i+1)">{{ r.name }}</button></template><small class="work-muted">Поиск на текущем уровне. Для поиска по всему реестру выберите «Таблица».</small></div>
    <p v-if="notice" class="work-muted" role="status">{{ notice }}</p><p v-if="error" class="work-error" role="alert">{{ error }}</p>
    <div class="work-table-wrap registry-table" :aria-busy="busy"><table class="registry-grid"><colgroup>
        <col class="registry-col-name" /><col class="registry-col-inventory" /><col class="registry-col-code" /><col class="registry-col-metrology" /><col class="registry-col-serial" /><col class="registry-col-type" /><col class="registry-col-mol" /><col class="registry-col-holder" /><col class="registry-col-location" /><col class="registry-col-status" /><col class="registry-col-date" /><col class="registry-col-composition" />
      </colgroup><thead><tr><th scope="col"><button type="button" @click="toggleSort('name')">Наименование <span v-if="sort==='name'">{{ direction==='asc'?'↑':'↓' }}</span></button></th><th scope="col"><button type="button" @click="toggleSort('inventory')">Инв. номер <span v-if="sort==='inventory'">{{ direction==='asc'?'↑':'↓' }}</span></button></th><th scope="col"><button type="button" @click="toggleSort('code')">Код оборудования <span v-if="sort==='code'">{{ direction==='asc'?'↑':'↓' }}</span></button></th><th scope="col">Метрология</th><th scope="col">Заводской №</th><th scope="col">Тип</th><th scope="col">МОЛ</th><th scope="col">Фактический владелец</th><th scope="col">Местонахождение</th><th scope="col">Статус</th><th scope="col"><button type="button" @click="toggleSort('date')">Дата учёта <span v-if="sort==='date'">{{ direction==='asc'?'↑':'↓' }}</span></button></th><th scope="col">Состав</th></tr></thead>
      <tbody><tr v-for="r in rows" :key="r.id" @dblclick="open(r)"><td><div class="registry-name"><button v-if="mode==='tree'&&r.childrenCount" type="button" :aria-label="`Открыть состав ${r.name}`" title="Открыть состав" @click.stop="descend(r)"><Icon name="lucide:chevron-right" /></button><Icon v-else :name="r.childrenCount?'lucide:boxes':'lucide:package'" /><button class="registry-name-link" type="button" :disabled="opening" :title="`Карточка: ${r.name}`" @click="open(r)"><span class="registry-name-text">{{ r.name }}</span></button></div></td><td class="registry-nowrap" :title="r.inventoryNumber||'—'"><span class="registry-cell-text">{{ r.inventoryNumber||'—' }}</span></td><td class="registry-nowrap" :title="r.equipmentCode"><span class="registry-cell-text">{{ r.equipmentCode }}</span></td><td class="registry-metro"><button type="button" :disabled="opening" :aria-label="'Метрология, '+r.equipmentCode" @dblclick.stop @click.stop="open(r,true)"><DueBadge :value="r.maintenance" :day="today" compact /></button></td><td :title="r.serialNumber||'—'"><span class="registry-cell-text">{{ r.serialNumber||'—' }}</span></td><td :title="r.typeName"><span class="registry-cell-text">{{ r.typeName }}</span></td><td :title="r.molName||'—'"><span class="registry-cell-text">{{ r.molName||'—' }}</span></td><td :title="r.holderName||'—'"><span class="registry-cell-text">{{ r.holderName||'—' }}</span></td><td :title="[r.territoryName,r.orgDepartmentName||r.departmentName,r.locationName].filter(Boolean).join(' · ')||'—'"><span class="registry-cell-text">{{ [r.territoryName,r.orgDepartmentName||r.departmentName,r.locationName].filter(Boolean).join(' · ')||'—' }}</span></td><td :title="r.statusName||'—'"><span class="registry-cell-text">{{ r.statusName||'—' }}</span></td><td class="registry-nowrap" :title="displayRegistryDate(r.accountingDate)"><span class="registry-cell-text">{{ displayRegistryDate(r.accountingDate) }}</span></td><td><button v-if="r.childrenCount" type="button" title="Открыть состав" @click.stop="openComposition(r)">{{ r.childrenCount }} <Icon name="lucide:chevron-right" /></button><span v-else-if="r.parentId" :title="r.parentName||''">Компонент</span><span v-else>—</span></td></tr></tbody></table>
      <p v-if="!rows.length&&!error" class="work-empty">{{ busy?'Загрузка…':q||accountingFilter!=='all'||compositionFilter!=='all'?'Нет записей по заданным условиям.':'Нет зарегистрированного оборудования.' }}</p>
    </div>
    <div class="work-actions registry-pages"><span class="work-muted">Записей{{ mode==='tree'?' на уровне':'' }}: {{ total }}</span><span class="registry-spacer"/><button type="button" :disabled="page<=1||busy" @click="page--">‹</button><span>{{ page }} / {{ pages }}</span><button type="button" :disabled="page>=pages||busy" @click="page++">›</button></div>
  </section>
    <Modal v-if="editor" :title="current?.name||'Регистрация оборудования'" :subtitle="current?.equipmentCode||'Новая физическая единица'" icon="lucide:package" expandable :prevent-close="saving||metroEditing||metroSaving" wide grey-header compact-height full-height fixed-sections :content-height="740" @close="close">
      <div class="registry-form"><div ref="cardTabs" class="work-tabs" aria-label="Разделы карточки"><button type="button" :disabled="saving||metroEditing||metroSaving" :aria-pressed="cardTab==='main'" @click="cardTab='main'">Характеристики</button><button type="button" :disabled="saving||metroEditing||metroSaving" :aria-pressed="cardTab==='assignment'" @click="cardTab='assignment'">Ответственность и местонахождение</button><button type="button" :disabled="saving||metroEditing||metroSaving" :aria-pressed="cardTab==='composition'" @click="cardTab='composition'">Состав</button><template v-if="current"><button type="button" :disabled="saving||metroEditing||metroSaving" :aria-pressed="cardTab==='documents'" @click="cardTab='documents'">Документы</button><button type="button" :disabled="saving||metroEditing||metroSaving" :aria-pressed="cardTab==='photos'" @click="cardTab='photos'">Фотографии</button><button type="button" :disabled="saving||metroEditing||metroSaving" :aria-pressed="cardTab==='metrology'" @click="cardTab='metrology'">Метрология</button></template></div>
      <div :key="cardTab" class="registry-form-scroll">
      <MetrologyPanel :focus-schedule="focusSchedule" ref="metroPanel" v-if="current && cardTab==='metrology'" :asset-id="current.id" :can-create="canCreate" :can-update="canUpdate" :today="today" @saved="load" @editing="metroEditing=$event" @saving="metroSaving=$event"/>
      <AssetAttachments v-else-if="current && attachmentKind" :key="current.id" :asset-id="current.id" :kind="attachmentKind" />
      <form v-else :id="registryFormId" class="work-form" @submit.prevent="save"><fieldset :disabled="saving||!writable">
        <template v-if="cardTab==='main'"><div class="work-two"><label>Код оборудования<input v-model="form.equipmentCode" :disabled="!!current" required maxlength="255" /></label><label>Заводской номер<input v-model="form.serialNumber" maxlength="255" /></label></div>
          <ReferencePicker kind="catalog" source="registry" label="Номенклатура" :model-value="form.catalogItemId" :current-name="current?.name" :disabled="!writable" required @update:model-value="form.catalogItemId=$event" />
          <p class="work-muted registry-catalog-help">Номенклатура — модель или вид изделия из справочника, общий для одинаковых экземпляров. Если нужной позиции нет, добавьте её в «Справочники → Номенклатура».</p>
          <h3 class="registry-heading">Бухгалтерский объект</h3>
          <template v-if="current"><div class="registry-read-grid"><div><small>Инвентарный номер</small><strong>{{ current.inventoryNumber||'Не присвоен' }}</strong></div><div><small>Первоначальная стоимость объекта</small><strong>{{ cost(current.initialCost) }}</strong></div><div><small>Дата постановки на учёт</small><strong>{{ displayRegistryDate(current.accountingDate) }}</strong></div><div><small>Категория</small><strong>{{ current.category==='OS'?'ОС':current.category==='TMC'?'ТМЦ':'—' }}</strong></div><div><small>Лизинг</small><strong>{{ current.leased===null?'—':current.leased?'Да':'Нет' }}</strong></div></div><p class="work-muted">Бухгалтерские данные общие для связанных экземпляров. Изменение объекта и переназначение номера будут отдельной операцией.</p></template>
          <template v-else><label>Связь с бухгалтерским объектом<select v-model="accountMode"><option value="none">Без бухгалтерского объекта / номер не указан</option><option value="existing">Существующий объект</option><option value="new">Создать новый объект</option></select></label>
            <ReferencePicker v-if="accountMode==='existing'" kind="accounting" source="registry" label="Инвентарный номер" :model-value="form.accountingId" required @update:model-value="form.accountingId=$event" />
            <template v-if="accountMode==='new'"><div class="work-two"><label>Инвентарный номер<input v-model="account.inventoryNumber" required maxlength="255" /></label><label>Первоначальная стоимость объекта без НДС, ₽<input v-model="account.initialCost" inputmode="decimal" maxlength="19" placeholder="Не указано" /></label></div><div class="work-two"><label>Дата постановки на учёт<TripDateInput v-model="dateText" label="Дата постановки на учёт" :disabled="saving||!writable" /></label><label>ОС/ТМЦ<select v-model="account.category"><option :value="null">Не указано</option><option value="OS">ОС</option><option value="TMC">ТМЦ</option></select></label></div><label>Лизинг<select v-model="account.leased"><option :value="null">Не указано</option><option :value="true">Да</option><option :value="false">Нет</option></select></label></template>
          </template>
          <label class="registry-note">Примечание<textarea v-model="form.note" rows="3" maxlength="10000" /></label>
        </template>
        <template v-else-if="cardTab==='assignment'"><template v-if="current"><p class="work-muted">Текущая ответственность. Территорию и подразделение можно уточнить с сохранением истории.</p><div class="registry-read-grid"><div v-for="f in assignmentFields" :key="f.key"><small>{{ f.label }}</small><strong>{{ readLabel(current[f.name]) }}</strong></div></div><p v-if="current.parentId!==null||current.childrenCount>0" class="work-muted">Организационная принадлежность комплекса изменяется единой операцией движения.</p><div v-else-if="canUpdate" class="work-actions"><button v-if="!orgEditing" type="button" @click="beginOrgEdit"><Icon name="lucide:pencil"/> Изменить территорию и подразделение</button></div><div v-if="orgEditing" class="work-two"><ReferencePicker v-for="f in orgFields" :key="f.key" :kind="f.kind" source="registry" :label="f.label" :current-name="String(current[f.name]??'')" :model-value="orgDraft[f.key]" @update:model-value="orgDraft[f.key]=$event"/></div></template><p v-else-if="form.parentId!==null" class="work-muted">Ответственность и местонахождение наследуются от выбранного комплекса при регистрации; технический статус компонента пока не задан.</p><div v-else class="work-two"><ReferencePicker v-for="f in assignmentFields" :key="f.key" :kind="f.kind" source="registry" :label="f.label" :model-value="assign[f.key]" @update:model-value="assign[f.key]=$event" /></div></template>
        <template v-else><template v-if="current"><div class="registry-read-grid"><div><small>Родительский комплекс</small><strong>{{ current.parentName||'Самостоятельная единица' }} {{ current.parentCode||'' }}</strong></div><div><small>Прямых компонентов</small><strong>{{ current.childrenCount }}</strong></div></div><p class="work-muted">Чтобы просмотреть вложения, откройте состав из таблицы или иерархии. Изменение комплектации существующего имущества будет отдельной операцией.</p></template><template v-else><ReferencePicker kind="parents" source="registry" label="Родительский комплекс (необязательно)" :model-value="form.parentId" :current-name="trail[trail.length-1]?.name" @update:model-value="form.parentId=$event" /><p class="work-muted">Физическая связь с комплексом не определяет автоматически принадлежность бухгалтерскому объекту.</p></template></template>
      </fieldset></form>
      </div>
      <p v-if="formError" class="work-error" role="alert">{{ formError }}</p>
      </div>
      <template #footer>
        <span class="registry-footer-label work-muted">{{ metroEditing?'Запись обслуживания':current?(canUpdate?'Карточка оборудования':'Режим просмотра'):'Регистрация оборудования' }}</span>
        <template v-if="current && cardTab==='assignment' && orgEditing">
          <button type="button" :disabled="saving" @click="orgEditing=false;formError=''">Отменить</button>
          <button type="button" class="work-primary" :disabled="saving" @click="saveOrg">Сохранить назначение</button>
        </template>
        <button v-else-if="!metroEditing" type="button" :disabled="saving||metroSaving" @click="close">{{ writable&&!attachmentKind&&!(current&&cardTab==='assignment')?'Отменить':'Закрыть' }}</button>
        <button v-if="writable&&!attachmentKind&&!(current&&cardTab==='assignment')" :form="registryFormId" class="work-primary" type="submit" :disabled="saving">{{ saving?'Сохранение…':'Сохранить' }}</button>
        <template v-if="metroEditing">
          <button type="button" :disabled="metroSaving" @click="metroPanel?.cancel()">Отменить</button>
          <button type="button" class="work-primary" :disabled="metroSaving" @click="metroPanel?.submit()">{{ metroSaving?'Сохранение…':'Сохранить запись' }}</button>
        </template>
      </template>
    </Modal>
</template>
<style scoped>
.ointo-registry{display:flex;flex-direction:column;gap:8px;flex:1 1 auto;min-height:0;min-width:0;overflow:hidden}.registry-tools{gap:6px}.registry-tools .registry-search{flex:1 1 270px;width:auto;max-width:480px;min-width:160px}.registry-tools select{width:auto;max-width:190px}.registry-spacer{flex:1}.registry-table{flex:1 1 auto;min-height:0;border:1px solid var(--work-line);border-radius:6px;scrollbar-width:thin}.registry-table th{position:sticky;top:0;background:var(--work-panel);z-index:1;white-space:nowrap}.registry-table th,.registry-table td{padding:5px 8px;font-size:12px;vertical-align:middle}/* OINTO registry: local column widths; narrow viewports scroll instead of shrinking columns. */
.registry-table{min-width:0;max-width:100%;overflow:auto}
.registry-table .registry-grid{table-layout:fixed;width:100%;min-width:1724px}
.registry-grid .registry-col-name{width:320px}
.registry-grid .registry-col-inventory{width:114px}
.registry-grid .registry-col-code{width:136px}
.registry-grid .registry-col-serial{width:126px}
.registry-grid .registry-col-type{width:130px}
.registry-grid .registry-col-mol{width:120px}
.registry-grid .registry-col-holder{width:150px}
.registry-grid .registry-col-location{width:165px}
.registry-grid .registry-col-status{width:100px}
.registry-grid .registry-col-date{width:105px}
.registry-grid .registry-col-composition{width:104px}
.registry-table .registry-grid th,.registry-table .registry-grid td{min-width:0;max-width:none;overflow:hidden;padding:4px 7px;line-height:1.35;white-space:nowrap;text-overflow:ellipsis}
.registry-cell-text{display:block;min-width:0;max-width:100%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.registry-table .registry-grid td:first-child{white-space:normal;overflow-wrap:anywhere}
.registry-table .registry-grid th button{max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.registry-table th button,.registry-name .registry-name-link{border:0;background:transparent;padding:0;color:inherit;box-shadow:none;text-align:left;font:inherit}.registry-name-link:hover{text-decoration:underline}.registry-name{display:flex;align-items:center;gap:5px;min-width:0;max-width:100%;overflow:hidden}
.registry-name > :not(.registry-name-link){flex:0 0 auto}
.registry-name > button:not(.registry-name-link){padding:0;border:0;background:transparent;line-height:1;box-shadow:none}
.registry-name .registry-name-link{display:block;flex:1 1 0;min-width:0;max-width:100%;overflow:hidden;white-space:normal}
.registry-name-text{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere;white-space:normal;line-height:1.35;max-height:2.7em}
.registry-grid td:last-child button{display:inline-flex;align-items:center;gap:3px;padding:1px 4px;max-width:100%;white-space:nowrap}
.registry-pages,.registry-breadcrumb{flex:none}.registry-breadcrumb{font-size:12px}.registry-form{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;min-width:0;gap:8px;overflow:hidden}
/* OINTO v0.6a.1: fixed tabs and footer; only tab content scrolls. */
.registry-form > .work-tabs{flex:0 0 auto;min-width:0;flex-wrap:wrap;overflow:visible;gap:5px;padding-bottom:6px}
.registry-form > .work-tabs button{font-size:12px;padding:5px 8px;max-width:100%;white-space:normal;overflow-wrap:anywhere}
.registry-form-scroll{flex:1 1 0;min-height:0;min-width:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:3px 6px 4px 3px}
.registry-form > .work-error{flex:0 0 auto;max-height:min(96px,18dvh);overflow-y:auto;margin:0!important;padding:6px 9px;overflow-wrap:anywhere}.registry-form fieldset{gap:10px}.registry-read-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 15px}.registry-read-grid div{display:grid;gap:3px;overflow-wrap:anywhere}.registry-read-grid small{color:var(--work-muted)}.registry-read-grid strong{font-size:13px;font-weight:500}.registry-heading{font-size:14px;font-weight:650}
.registry-form :deep(input),.registry-form :deep(select){padding:5px 8px}.registry-form :deep(.work-tabs){padding-bottom:5px}.registry-form :deep(.ointo-ref){min-width:0}
/* OINTO v0.6a.2: reuse the ODIS date control without importing department CSS. */
.registry-form :deep(.trip-date-control){display:flex;position:relative;width:100%;min-width:0}
.registry-form :deep(.trip-date-text){width:100%;padding-right:40px}
.registry-form :deep(.trip-date-calendar){position:absolute;right:1px;top:1px;bottom:1px;width:34px;display:flex;align-items:center;justify-content:center;border-left:1px solid var(--work-line);border-radius:0 5px 5px 0;background:var(--work-panel);color:var(--work-text);font-size:20px}
.registry-form :deep(.trip-date-calendar input[type=date]){position:absolute;inset:0;width:100%;height:100%;opacity:0;padding:0;cursor:pointer}
.registry-form :deep(.trip-date-calendar input::-webkit-calendar-picker-indicator){position:absolute;inset:0;width:100%;height:100%;margin:0;padding:0;cursor:pointer}
.registry-form :deep(.trip-date-calendar:focus-within){outline:2px solid var(--work-accent);outline-offset:1px}
.registry-form :deep(.trip-date-calendar.is-disabled){opacity:.5}
.registry-form :deep(.trip-date-calendar.is-disabled input){cursor:not-allowed}.registry-table button:focus-visible{outline:2px solid var(--work-accent);outline-offset:-2px}@media(max-width:750px){.registry-tools select{max-width:none;flex:1}.registry-read-grid{grid-template-columns:1fr}}
.registry-footer-label{margin-right:auto;font-size:12px}
.registry-grid .registry-col-metrology{width:154px}
.registry-metro button{display:flex;align-items:center;justify-content:flex-start;color:inherit;font:inherit;max-width:100%;padding:2px 0;background:none;border:0}
.registry-form{gap:0}
.registry-form>.work-tabs{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:thin;gap:5px;padding:0!important;border-bottom:1px solid var(--space-window-line,var(--work-line))}
.registry-form>.work-tabs button{flex:none;white-space:nowrap;font-size:13px;padding:9px 12px;border-radius:5px 5px 0 0;border-bottom:none}
.registry-form>.work-tabs button[aria-pressed=true]{background:var(--space-window-hover,var(--work-bg));color:inherit;border-color:var(--work-line);box-shadow:inset 0 3px #2894b6}
.registry-form-scroll{padding:12px 8px 20px;scroll-padding-block:14px 22px;overflow-x:hidden;scrollbar-gutter:stable}
.registry-form-scroll .work-form,.registry-form-scroll fieldset{grid-template-columns:minmax(0,1fr);min-width:0}
.registry-form .registry-note{min-width:0;display:grid;grid-template-columns:minmax(0,1fr);gap:6px}
.registry-form .registry-note textarea{display:block;min-height:90px;max-width:100%;resize:vertical;scroll-margin-block:12px}
.registry-form :deep(.work-two)>*,.registry-form fieldset>*{min-width:0}
@media(max-width:650px){.registry-footer-label{display:none}.registry-form-scroll{padding-inline:2px}.registry-form>.work-tabs button{font-size:12px;padding:7px 8px}}
</style>
