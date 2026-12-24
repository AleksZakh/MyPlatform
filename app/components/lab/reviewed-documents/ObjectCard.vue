<script setup lang="ts">
import {useReviewFeedback} from './reviewFeedback'
const {notify,errors}=useReviewFeedback()
import {computed,onMounted,onBeforeUnmount,ref} from 'vue'
import {displayRegistryMixture} from '~~/shared/lab-reviewed-documents/registry'
import ReviewLookup from './ReviewLookup.vue'
import ReviewDetails from './ReviewDetails.vue'
import CreateReview from './CreateReview.vue'
import {REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE as DICT} from '~~/shared/lab-reviewed-documents/catalog'
import type {ReviewOption} from '~~/shared/lab-reviewed-documents/create'
const props=defineProps<{fixedObject?:ReviewOption;dialog?:boolean}>()
const tabs={documents:'Документы и составы',layers:'Слои и конструктивы',reviewers:'Исполнители',contracts:'Договоры',contractors:'Подрядчики',suppliers:'Поставщики смеси',manufacturers:'Производители',components:'Материалы и производители'}
type Tab=keyof typeof tabs
type Row={id:number;name:string;detail?:string;count:number;pinned:boolean;hidden:boolean}
type Info={name:string;fullName:string|null;note:string|null}
const tab=ref<Tab>('documents'),object=ref<ReviewOption|null>(null),choice=ref<ReviewOption|null>(null)
const focus=ref<{tab:Tab;row:Row}>()
const rows=ref<Row[]>([]),search=ref(''),page=ref(1),more=ref(false),busy=ref(false),saving=ref(false),error=ref('')
const canUpdate=ref(false),canViewInfo=ref(false),canEditInfo=ref(false),info=ref<Info|null>(null)
const detail=ref<number>(),edit=ref<number>(),repeat=ref<number>(),form=ref(false)
const base='/api/lab/reviewed-documents/'
const emit=defineEmits<{changed:[]}>()
const participant=computed(()=>tab.value==='contractors'||tab.value==='suppliers'||tab.value==='manufacturers'?tab.value:null)
const lookup=computed(()=>participant.value||'contracts')
const message=(e:any)=>e?.data?.data?.message||e?.data?.message||e?.message||'Операция не выполнена.'
let generation=0
onBeforeUnmount(()=>{generation++})
onMounted(async()=>{
  if(props.fixedObject)selectObject(props.fixedObject)
  const check=async(resource:string,action:string)=>{
    try{return (await $fetch<{allowed:boolean}>('/api/access/check',{query:{resource,action},retry:0})).allowed}catch{return false}
  }
  canUpdate.value=await check(DICT,'VIEW')&&await check(DICT,'UPDATE')
  if(props.fixedObject)return
  canViewInfo.value=await check('lab.test-objects','VIEW')
  canEditInfo.value=canViewInfo.value&&await check('lab.test-objects','UPDATE')
})
async function load(p=1){
  const g=++generation
  rows.value=[];more.value=false;error.value='';page.value=p;busy.value=false
  if(!object.value)return
  busy.value=true
  try{
    const res=await $fetch<{rows:Row[];hasNext:boolean}>(base+'object-card',{query:{id:object.value.id,tab:tab.value,page:p,search:search.value,group:focus.value?.tab,groupId:focus.value?.row.id},retry:0})
    if(g===generation){rows.value=res.rows;more.value=res.hasNext}
  }catch(e){if(g===generation)error.value=message(e)}
  finally{if(g===generation)busy.value=false}
}
function switchTab(t:Tab,group?:Row){focus.value=group?{tab:tab.value,row:group}:undefined;tab.value=t;choice.value=null;search.value='';info.value=null;void load()}
function selectObject(x:ReviewOption|null){object.value=x;switchTab('documents')}
async function save(path:string,body:unknown){
  if(!object.value||saving.value)return
  saving.value=true;error.value=''
  try{
    await $fetch(base+path,{method:'POST',body:body as Record<string,unknown>,headers:{'x-space-rrd':'1'},retry:0})
    choice.value=null;search.value='';await load();notify('Изменения в карточке сохранены');emit('changed')
  }catch(e){error.value=message(e)}finally{saving.value=false}
}
function preference(organizationId:number,mode:'pin'|'hide'|'reset'){
  if(mode==='hide'&&!window.confirm('Убрать из обычных подсказок на этом объекте? История и выбор через «Показать все» сохранятся.'))return
  void save('object-card',{objectId:object.value?.id,organizationId,role:participant.value,mode})
}
function contract(contractId:number,link:boolean){
  if(!link&&!window.confirm('Снять привязку договора к объекту? Используемую привязку система сохранит.'))return
  void save('dictionaries',{kind:'contractObjects',objectId:object.value?.id,contractId,link})
}
async function basics(){
  if(!object.value||saving.value)return
  saving.value=true;error.value=''
  try{
    if(info.value&&canEditInfo.value){
      const {name,fullName,note}=info.value
      await $fetch('/api/lab/objects/'+object.value.id,{method:'PUT',body:{name,fullName:fullName||null,note:note||null},retry:0})
      object.value={id:object.value.id,name:name.trim()};info.value=null;notify('Сведения об объекте сохранены');emit('changed')
    }else{
      const r=await $fetch<{data:Info}>('/api/lab/objects/'+object.value.id,{retry:0})
      info.value=r.data
    }
  }catch(e){error.value=message(e)}finally{saving.value=false}
}
function rowContent(r:Row){
  if(tab.value!=='documents')return {title:r.name,info:r.detail}
  const parts=r.name.split(' · ')
  const code=parts[0]?.split(' ')[1]||''
  if(parts[1])parts[1]=displayRegistryMixture(code,parts[1])
  const result=r.detail?.match(/ · (Рекомендовано|Не рекомендовано)$/u)
  return {title:parts.join(' · '),info:result?r.detail?.slice(0,result.index):r.detail,status:result?.[1]}
}
const listed=computed(()=>rows.value.map(r=>({...r,...rowContent(r)})))
function editor(id?:number,repeated=false){detail.value=undefined;edit.value=repeated?undefined:id;repeat.value=repeated?id:undefined;form.value=true}
function refresh(){notify('Реестр обновлён');detail.value=undefined;form.value=false;emit('changed');void load()}

errors(()=>error.value)
</script>
<template>
  <section class="object-card" :class="{standalone:dialog}">
    <div class="object-top">
    <ReviewLookup v-if="!fixedObject" :model-value="object" :disabled="saving" class="grow" kind="objects" label="Объект строительства" @update:model-value="selectObject"/>
      <strong v-else class="grow">Реестр рассмотренной документации</strong>
      <div v-if="object" class="bar actions">
        <UButton v-if="canViewInfo" color="neutral" variant="outline" icon="lucide:info" :disabled="saving" @click="info?info=null:basics()">{{info?'Закрыть сведения':'Основные сведения'}}</UButton>
        <UButton icon="lucide:plus" :disabled="saving" @click="editor()">Добавить запись</UButton>
      </div>
    </div>
    <div v-if="!object" class="empty">
      <Icon name="lucide:building-2" size="32"/>
      <strong>Выберите объект строительства</strong>
      <p>Здесь появятся документы, участники, договоры и материалы объекта.</p>
    </div>
    <template v-else>
      <div v-if="info" class="fields">
        <label>Объект<input v-model="info.name" :readonly="!canEditInfo"/></label>
        <label>Полное название<textarea v-model="info.fullName" :readonly="!canEditInfo"/></label>
        <label>Примечание<textarea v-model="info.note" :readonly="!canEditInfo"/></label>
        <UButton v-if="canEditInfo" :disabled="saving||!info.name.trim()" @click="basics">Сохранить в общем справочнике объектов</UButton>
      </div>
      <nav class="category" aria-label="Категории объекта">
        <button v-for="(label,key) in tabs" :key="key" type="button" :disabled="saving" :aria-pressed="tab===key" @click="switchTab(key)">{{label}}</button>
      </nav>
      <div v-if="focus" class="bar">
        <UButton size="sm" color="neutral" variant="outline" icon="lucide:arrow-left" @click="switchTab(focus.tab)">{{tabs[focus.tab]}}</UButton>
        <strong class="grow">{{focus.row.name}} {{focus.row.detail}}</strong>
        <UButton size="sm" variant="ghost" @click="switchTab('documents')">Все документы</UButton>
      </div>
      <p v-if="participant" class="text-muted">Состав участников определяется по записям РРД. Закрепление и скрытие меняют только подсказки на этом объекте.</p>
      <div v-if="canUpdate&&(participant||tab==='contracts')" class="bar">
        <ReviewLookup :key="lookup" v-model="choice" class="grow" :label="tab==='contracts'?'Добавить договор':'Добавить организацию из справочника'" :kind="lookup" :disabled="saving"/>
        <UButton size="sm" :disabled="saving||!choice" @click="choice&&(participant?preference(choice.id,'pin'):contract(choice.id,true))">{{participant?'Закрепить':'Привязать'}}</UButton>
      </div>
      <div class="bar finder">
        <label class="grow"><Icon name="lucide:search" size="16"/>
        <input v-model="search" :aria-label="'Поиск в разделе «'+tabs[tab]+'»'" maxlength="500" :placeholder="'Поиск в разделе «'+tabs[tab]+'»'" @keydown.enter.prevent="load()"/></label>
        <UButton color="neutral" variant="outline" size="sm" :disabled="busy||saving" @click="load()">Найти</UButton>
        <UButton v-if="search" color="neutral" variant="ghost" size="sm" @click="search='';load()">Сбросить</UButton>
      </div>
      <div :key="[tab,object.id,page,focus?.row.id,busy].join('-')" class="entries" :aria-busy="busy">
      <p v-if="error" role="alert" class="text-error">{{error}}</p>
      <p v-else-if="busy" role="status">Загрузка…</p>
      <p v-else-if="!rows.length" class="text-muted">В этом разделе нет подходящих записей.</p>
      <div v-for="r in listed" :key="r.id" class="bar entry">
        <div v-if="tab==='documents'" class="file-icon"><Icon name="lucide:file-text" size="17"/></div>
        <div class="grow">
          <button v-if="tab==='documents'" type="button" class="record" @click="detail=r.id">{{r.title}}</button>
          <strong v-else>{{r.title}}</strong>
          <p v-if="r.info" class="text-muted">{{r.info}}</p>
        </div>
        <span v-if="r.status" class="verdict" :class="{negative:r.status==='Не рекомендовано'}">{{r.status}}</span>
        <UButton v-if="tab!=='documents'&&r.count" size="xs" color="neutral" variant="outline" :disabled="saving" @click="switchTab('documents',r)">Документов — {{r.count}}</UButton>
        <span v-else-if="tab!=='documents'" class="text-muted">Нет документов</span>
        <span v-if="participant" class="text-muted">{{r.hidden?'Скрыто из подсказок':r.pinned?'Закреплено':'Из реестра'}}</span>
        <UButton v-if="tab==='documents'" size="sm" variant="outline" trailing-icon="lucide:chevron-right" @click="detail=r.id">Открыть</UButton>
        <UButton v-if="canUpdate&&tab==='contracts'&&!r.count" size="xs" color="error" variant="ghost" :disabled="saving" @click="contract(r.id,false)">Отвязать</UButton>
        <template v-if="participant&&canUpdate">
          <UButton v-if="r.pinned||r.hidden" size="xs" color="neutral" variant="outline" :disabled="saving" @click="preference(r.id,'reset')">{{r.hidden?'Вернуть':'Снять закрепление'}}</UButton>
          <UButton v-else size="xs" variant="outline" :disabled="saving" @click="preference(r.id,'pin')">Закрепить</UButton>
          <UButton v-if="!r.hidden" size="xs" color="neutral" variant="ghost" :disabled="saving" @click="preference(r.id,'hide')">Скрыть</UButton>
        </template>
      </div>
      </div>
      <div v-if="more||page>1" class="bar pages">
        <UButton size="xs" :disabled="busy||page===1" @click="load(page-1)">Назад</UButton>Страница {{page}}
        <UButton size="xs" :disabled="busy||!more" @click="load(page+1)">Далее</UButton>
      </div>
      <ReviewDetails v-if="detail" :id="detail" @close="detail=undefined" @archived="refresh" @edit="editor($event)" @repeat="editor($event,true)"/>
      <CreateReview v-if="form" :initial-object="fixedObject || object" :edit-id="edit" :repeat-id="repeat" @close="form=false" @saved="refresh"/>
    </template>
  </section>
</template>
<style scoped>
.object-card,.fields{display:flex;flex-direction:column;gap:.75rem;min-width:0;font-size:13px;overflow-wrap:anywhere}
.bar{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem}
.entry{padding:.55rem 0;border-bottom:1px solid var(--ui-border)}
.grow{flex:1 1 16rem;min-width:0}
.fields{padding:1rem;background:var(--ui-bg-elevated);border-radius:8px}
.fields label{display:grid;gap:.2rem}
input,textarea{background:var(--ui-bg);color:inherit;border:1px solid var(--ui-border);border-radius:6px;padding:.45rem .6rem}

.object-card{box-sizing:border-box;width:100%;min-width:0;--line:var(--space-erg-line,var(--ui-border));--blue:var(--ui-primary,#215bd8);--muted:var(--space-erg-muted,var(--ui-text-muted));container-type:inline-size;line-height:1.42}
.standalone{align-self:stretch;flex:1 0 auto;height:100%;min-height:0;padding:18px clamp(14px,2vw,28px) 12px;gap:13px}
.object-card>*{flex-shrink:0}
.object-top{display:flex;gap:16px;align-items:flex-start;min-width:0}
.object-top .actions{padding-top:21px}.object-top>strong+.actions{padding-top:0}
.object-top :deep(.rrd-choice){align-items:center;line-height:1.46;border-radius:7px;min-height:36px}
.object-top :deep(.rrd-choice > span:first-child){font-weight:550}
.object-top :deep(.rrd-lookup-bar){align-items:flex-start}
.object-top :deep(.rrd-label){font-size:13px;color:var(--muted)}
.category{display:flex;align-items:stretch;flex-wrap:wrap;column-gap:clamp(12px,1.4cqw,22px);border-bottom:1px solid var(--line);padding-top:1px}
.category button{cursor:pointer;font-size:13px;font-weight:550;padding:8px 0 10px;color:var(--muted);border-bottom:3px solid transparent}
.category button[aria-pressed="true"]{color:var(--blue);border-color:currentColor}
.category button:hover,.record:hover{color:var(--blue)}
.category button:disabled{opacity:.65;cursor:default}
.finder label{display:flex;align-items:center;position:relative}
.finder label>span,.finder label>svg{position:absolute;left:10px;color:var(--muted);pointer-events:none}
.finder input{width:100%;padding-left:34px;min-height:35px;border-radius:7px}
.entries{min-width:0;border:1px solid var(--line);border-radius:9px}
.standalone .entries{min-height:155px;flex:1 1 auto;overflow:auto;scrollbar-gutter:stable;overscroll-behavior:contain}
.entries>p{padding:22px 16px;text-align:center}
.entry{padding:9px 13px;gap:12px;border-color:var(--line)}
.entry:last-child{border-bottom:0}
.entry:hover{background:color-mix(in srgb,var(--blue) 4%,transparent)}
.entry p{font-size:12px;margin-top:3px;color:var(--muted)}
.record{text-align:left;cursor:pointer;font-weight:600;line-height:1.4;overflow-wrap:anywhere}
.file-icon{width:32px;height:34px;display:grid;place-items:center;color:var(--blue);background:color-mix(in srgb,currentColor 8%,transparent);border-radius:7px}
.verdict{display:inline-flex;align-items:center;gap:6px;font-size:12px;background:color-mix(in srgb,currentColor 8%,transparent);padding:4px 9px;border-radius:14px;font-weight:550;color:#10744f}
.verdict::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}
.verdict.negative{color:#b53239}.dark .verdict{color:#70e6b2}.dark .negative{color:#ff9fa6}
.empty{display:grid;justify-items:center;text-align:center;gap:7px;padding:clamp(30px,10vh,110px) 16px;color:var(--muted)}
.empty strong{font-size:16px;color:var(--space-erg-text,var(--ui-text-highlighted))}
.pages{justify-content:flex-end;gap:15px}
@container(max-width:900px){.object-top{display:grid;grid-template-columns:minmax(0,1fr);gap:9px}.object-top .actions{padding:0}.category{gap:0 15px}.category button{padding:6px 0}}
@container(max-width:600px){.entry{gap:6px;padding:9px}.entry .grow{flex:1 1 100%}.file-icon{display:none}.entry .verdict{margin-right:auto}.category{flex-wrap:nowrap;overflow:auto;scrollbar-width:thin}.category button{white-space:nowrap}.finder .grow{flex:1 1 130px}}
@media(max-height:680px),(max-width:680px){.standalone{height:auto}.standalone .entries{overflow:visible;min-height:0}}
</style>
