<script setup lang="ts">
import {useReviewFeedback} from './reviewFeedback'
const {errors,notices}=useReviewFeedback()
import ReviewSelect from './ReviewSelect.vue'
import HandbookExport from '../HandbookExport.vue'
import {computed,onBeforeUnmount,onMounted,ref} from 'vue'
import HandbookSlidePanel from '../HandbookSlidePanel.vue'
import { requestDeletionReason } from '~/composables/useDeletionReason'
import { REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE as DICT } from '~~/shared/lab-reviewed-documents/catalog'
import { organizationLabel } from '~~/shared/lab-reviewed-documents/dictionaries'
import type { Organization, Source, RoleFilter } from '~~/shared/lab-reviewed-documents/organizations'
const url='/api/lab/reviewed-documents/organizations'
const legacy='/api/lab/manufacturer'
const lab='lab.manufacturers'
const labels={all:'Все роли',manufacturer:'Производители',supplier:'Поставщики',contractor:'Подрядчики'}
const role=ref<RoleFilter>('all')
const page=ref(1), size=ref(25), total=ref(0), desc=ref(false), search=ref('')
const pages=computed(()=>Math.max(1,Math.ceil(total.value/size.value)))
const rows=ref<Organization[]>([])
const access=ref({add:false,edit:false,make:false,update:false,remove:false})
const loading=ref(false),saving=ref(false),error=ref(''),notice=ref('')
const panel=ref<'party'|'source'|''>('')
const blank=():Organization=>({id:null,name:'',manufacturerId:null,isActive:true,isManufacturer:false,isSupplier:false,isContractor:false,sources:[],updatedAt:null})
const draft=ref(blank())
const source=ref<Source>({id:0,name:'',note:null,receipts:0})
const inputNote=ref(''),lookup=ref(''),origin=ref<'create'|'select'|'none'|'keep'>('none')
const candidates=ref<{id:number;name:string}[]>([])
const checked=ref(''),warnings=ref<string[]>([])
const message=(e:any)=>e?.data?.data?.message||e?.data?.message||e?.message||'Ошибка при работе со справочником.'
const proposed=computed(()=>{
  try{return organizationLabel(draft.value.name)}catch{return null}
})
const roles=(r:Organization)=>[r.isManufacturer?'Производитель':'',r.isSupplier?'Поставщик':'',r.isContractor?'Подрядчик':''].filter(Boolean)
const receipts=(r:Organization)=>r.sources.reduce((v,s)=>v+s.receipts,0)
const notes=(r:Organization)=>[...new Set(r.sources.map(s=>s.note).filter(Boolean))].join(' · ')
let generation=0,lookupGeneration=0,timer:ReturnType<typeof setTimeout>|undefined
async function load(p=1){
  clearTimeout(timer)
  const g=++generation
  loading.value=true;error.value=''
  try{
    const res=await $fetch<{rows:Organization[];total:number}>(url,{query:{page:p,pageSize:size.value,search:search.value,role:role.value,sort:desc.value?'desc':'asc'},retry:0})
    if(g!==generation)return
    if(!res.rows.length&&p>1){void load(1);return}
    page.value=p;rows.value=res.rows;total.value=res.total
  }catch(e){if(g===generation){rows.value=[];total.value=0;error.value=message(e)}}
  finally{if(g===generation)loading.value=false}
}
function delay(){clearTimeout(timer);generation++;loading.value=true;timer=setTimeout(()=>void load(),280)}
function close(){panel.value='';error.value='';warnings.value=[];checked.value='';notice.value='';lookupGeneration++}
function edit(r?:Organization){
  close()
  draft.value=r?{...r}:blank()
  panel.value='party'
  inputNote.value='';lookup.value='';candidates.value=[]
  origin.value=r?.manufacturerId?'keep':access.value.make&&!r?.sources.length?'create':'none'
}
function editSource(s?:Source){
  close()
  source.value=s?{...s}:{id:0,name:'',note:null,receipts:0}
  panel.value='source'
}
async function findManufacturer(){
  const g=++lookupGeneration
  try{
    const found=await $fetch<{id:number;name:string}[]>(url,{query:{search:lookup.value,freeOnly:'1'},retry:0})
    if(g===lookupGeneration)candidates.value=found
  }catch(e){if(g===lookupGeneration)error.value=message(e)}
}
async function save(){
  if(saving.value)return
  saving.value=true;error.value=''
  try{
    if(panel.value==='source'){
      const s=source.value
      await $fetch(s.id?legacy+'/'+s.id:legacy,{method:s.id?'PUT':'POST',body:{name:s.name.trim(),note:s.note?.trim()||null},retry:0})
    }else{
      const r=draft.value
      if(!proposed.value||!roles(r).length)throw Error('Заполните название и выберите хотя бы одну роль.')
      if(proposed.value!==r.name)throw Error('Подтвердите исправленный вариант названия.')
      const use=r.isManufacturer?origin.value:'none'
      if(use==='select'&&!r.manufacturerId)throw Error('Выберите производителя из списка.')
      if(r.name!==checked.value){
        const found=await $fetch<{rows:{label:string}[];limited:boolean}>('/api/lab/reviewed-documents/similar',{query:{kind:'counterparties',value:r.name,id:r.id??undefined},retry:0})
        checked.value=r.name
        warnings.value=found.rows.map(x=>x.label)
        if(found.limited)warnings.value.push('Показана часть совпадений')
        if(warnings.value.length)return
      }
      await $fetch(url,{method:'POST',headers:{'x-space-rrd':'1'},retry:0,body:{
        id:r.id,updatedAt:r.updatedAt,name:r.name,isActive:r.isActive,isManufacturer:r.isManufacturer,isSupplier:r.isSupplier,isContractor:r.isContractor,
        createSource:use==='create',manufacturerId:use==='keep'||use==='select'?r.manufacturerId:null,note:inputNote.value.trim()||null
      }})
    }
    close();notice.value='Изменения сохранены.';await load(page.value)
  }catch(e){error.value=message(e)}finally{saving.value=false}
}
async function remove(s:Source){
  if(saving.value||s.receipts)return
  const reason=requestDeletionReason(s.name)
  if(!reason)return
  saving.value=true
  try{await $fetch(legacy+'/'+s.id,{method:'DELETE',body:{reason},retry:0});close();await load(page.value)}
  catch(e){error.value=message(e)}finally{saving.value=false}
}
onMounted(async()=>{
  void load()
  const check=async(resource:string,action:string)=>{
    try{return (await $fetch<{allowed:boolean}>('/api/access/check',{query:{resource,action},retry:0})).allowed}catch{return false}
  }
  const [add,edit,make,update,remove]=await Promise.all([check(DICT,'CREATE'),check(DICT,'UPDATE'),check(lab,'CREATE'),check(lab,'UPDATE'),check(lab,'DELETE')])
  access.value={add,edit,make,update,remove}
})
onBeforeUnmount(()=>{generation++;lookupGeneration++;clearTimeout(timer)})

errors(()=>error.value)
notices(()=>notice.value)
</script>

<template>
  <section class="org-page">
    <header class="bar">
      <h1 class="grow text-2xl font-bold">Организации</h1>
      <HandbookExport kind="organizations" />
      <UButton v-if="access.add&&!panel" icon="lucide:plus" size="sm" @click="edit()">Добавить организацию</UButton>
      <UButton v-else-if="access.make&&!panel" icon="lucide:plus" size="sm" @click="editSource()">Добавить производителя</UButton>
    </header>
    <HandbookSlidePanel :open="!!panel">
      <form class="editor" @submit.prevent="save">
        <fieldset :disabled="saving">
          <template v-if="panel==='party'">
            <label>Название организации в РРД<input v-model="draft.name" maxlength="1000" required @input="warnings=[];checked=''"></label>
            <p v-if="proposed===null" class="text-error">Проверьте кавычки в названии.</p>
            <div v-else-if="proposed!==draft.name" class="bar">
              <span>Вариант для справочника — {{ proposed }}</span>
              <UButton type="button" size="xs" @click="draft.name=proposed||''">Применить</UButton>
            </div>
            <div class="bar flags">
              <label><input v-model="draft.isManufacturer" type="checkbox" :disabled="!!draft.sources.length"> Производитель</label>
              <label><input v-model="draft.isSupplier" type="checkbox"> Поставщик</label>
              <label><input v-model="draft.isContractor" type="checkbox"> Подрядчик</label>
              <label><input v-model="draft.isActive" type="checkbox"> Активна в РРД</label>
            </div>
            <template v-if="draft.isManufacturer">
              <div v-if="origin==='keep'" class="bar">
                <span class="grow">Входной контроль · {{ draft.sources[0]?.name || 'Связанный производитель' }}</span>
                <UButton v-if="draft.id" type="button" size="xs" color="neutral" variant="outline" @click="origin='none';draft.manufacturerId=null;draft.sources=draft.sources.slice(1)">Снять основную привязку</UButton>
              </div>
              <div v-else-if="!draft.sources.length" class="bar">
                <ReviewSelect v-model="origin" label="Использование во входном контроле" @change="draft.manufacturerId=null;origin==='select'&&findManufacturer()"
                  :items="[{value:'none' as const,label:'Только для РРД'},...(access.make?[{value:'create' as const,label:'Также создать во входном контроле'}]:[]),{value:'select' as const,label:'Связать с существующим производителем'}]"/>
                <input v-if="origin==='create'" v-model="inputNote" class="grow" placeholder="Примечание входного контроля">
                <template v-if="origin==='select'">
                  <input v-model="lookup" maxlength="500" class="grow" placeholder="Поиск производителя" @keydown.enter.prevent="findManufacturer">
                  <UButton type="button" size="sm" @click="findManufacturer">Найти</UButton>
                  <ReviewSelect v-model="draft.manufacturerId" label="Производитель входного контроля"
                      :items="[{value:null,label:candidates.length?'Выберите производителя':'Нет свободных производителей'},...candidates.slice(0,25).map(x=>({value:x.id,label:x.name}))]"/>
                  <span v-if="candidates.length>25">Уточните запрос для просмотра остальных вариантов.</span>
                </template>
              </div>
            </template>
            <p v-if="warnings.length" role="status">Похожие записи — {{warnings.join(', ')}}. Проверьте перед сохранением.</p>
          </template>
          <template v-else-if="panel==='source'">
            <strong>Производитель во входном контроле</strong>
            <label>Название<input v-model="source.name" required></label>
            <label>Примечание<input v-model="source.note"></label>
          </template>
          <div class="bar">
            <UButton type="submit" size="sm" :loading="saving">{{warnings.length?'Подтвердить сохранение':'Сохранить'}}</UButton>
            <UButton type="button" size="sm" color="neutral" variant="outline" @click="close">Отмена</UButton>
          </div>
        </fieldset>
      </form>
    </HandbookSlidePanel>
    <div class="bar">
      <input v-model="search" type="search" class="grow" placeholder="Название, прежнее написание или примечание" maxlength="500" @input="delay" @keydown.enter="load()">
      <ReviewSelect v-model="role" label="Роль" @change="load()" :items="(Object.keys(labels) as RoleFilter[]).map(k=>({value:k,label:labels[k]}))"/>
    </div>
    <p v-if="error" role="alert" class="text-error">{{error}}</p>
    <p v-else-if="notice" role="status" class="text-success">{{notice}}</p>
    <div class="gridbox" :aria-busy="loading">
      <table>
        <thead><tr>
          <th><button @click="desc=!desc;load()">Организация {{desc?'↓':'↑'}}</button></th>
          <th>Роли</th><th>Примечание</th><th>Поступления</th><th>Действия</th>
        </tr></thead>
        <tbody>
          <tr v-if="loading"><td colspan="5">Загрузка…</td></tr>
          <tr v-else-if="!rows.length"><td colspan="5">Организации не найдены</td></tr>
          <tr v-for="r in loading?[]:rows" :key="r.id?'org-'+r.id:'lab-'+r.manufacturerId">
            <td>
              <strong>{{r.name}}</strong>
              <p v-if="!r.id" class="text-muted">Только входной контроль</p>
              <p v-else-if="!r.isActive" class="text-muted">Неактивна в РРД</p>
              <details v-if="r.sources.length">
                <summary>Входной контроль · {{r.sources.length}}</summary>
                <div v-for="s in r.sources" :key="s.id" class="source">
                  <span>{{s.name}} · поступлений {{s.receipts}}</span>
                  <p v-if="s.note" class="text-muted">{{s.note}}</p>
                  <UButton v-if="access.update" size="xs" color="neutral" variant="ghost" :disabled="!!panel" @click="editSource(s)">Изменить</UButton>
                  <UButton v-if="access.remove&&!s.receipts&&!r.id" size="xs" color="error" variant="ghost" :disabled="saving||!!panel" @click="remove(s)">Удалить</UButton>
                </div>
              </details>
            </td>
            <td><div class="tags"><span v-for="t in roles(r)" :key="t">{{ t }}</span></div></td>
            <td><div class="notes" :title="notes(r)">{{notes(r)||'—'}}</div></td>
            <td>{{r.sources.length?receipts(r):'—'}}</td>
            <td>
              <UButton v-if="r.id?access.edit:access.add" size="xs" color="neutral" variant="outline" :disabled="!!panel||saving" @click="edit(r)">{{r.id?'Изменить':'Назначить роли'}}</UButton>
              <UButton v-if="r.sources.length===1&&access.update" size="xs" color="neutral" variant="ghost" :disabled="!!panel||saving" @click="editSource(r.sources[0]!)">Примечание</UButton>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <footer class="bar">
      <span class="grow">Всего организаций — {{total}}</span>
      <label>На странице <ReviewSelect v-model="size" label="Строк на странице" :items="[10,25,50].map(n=>({value:n,label:String(n)}))" @change="load()"/></label>
      <UButton size="sm" color="neutral" variant="outline" :disabled="page===1||loading" @click="load(page-1)">Назад</UButton>
      <span>{{page}} / {{pages}}</span>
      <UButton size="sm" color="neutral" variant="outline" :disabled="page>=pages||loading" @click="load(page+1)">Далее</UButton>
    </footer>
  </section>
</template>
<style scoped>
.org-page{position:absolute;inset:0;display:flex;flex-direction:column;gap:.6rem;padding:.9rem;overflow:auto;font-size:13px;color:var(--ui-text);background:var(--ui-bg)}
.bar,.tags{display:flex;align-items:center;flex-wrap:wrap;gap:.5rem}
.grow{flex:1 1 15rem;min-width:0}
.org-page input:not([type=checkbox]),.org-page select{max-width:100%;padding:.35rem .55rem;border:1px solid var(--ui-border-accented,var(--ui-border));border-radius:6px;background:var(--ui-bg);color:inherit}
.gridbox{flex:1;min-height:120px;overflow:auto;border:1px solid var(--ui-border);border-radius:8px}
table{width:100%;border-collapse:collapse;text-align:left;min-width:800px}
th{position:sticky;top:0;z-index:1;background:var(--ui-bg-elevated);font-size:12px;color:var(--ui-text-muted)}
td,th{padding:.45rem .6rem;border-bottom:1px solid var(--ui-border)}
td:first-child{width:32%;overflow-wrap:anywhere}
td:nth-child(2){width:22%}
td:nth-child(4){text-align:center}
td:last-child{white-space:nowrap}
.notes{max-width:22rem;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.tags{gap:.25rem}
.tags span{border-radius:5px;background:var(--ui-bg-elevated);padding:.12rem .4rem;font-size:12px}
summary{cursor:pointer;font-size:12px;color:var(--ui-text-muted);margin:.2rem 0}
.source{padding:.4rem;background:var(--ui-bg-elevated);margin-bottom:.25rem;border-radius:6px}
.editor{padding:.65rem;background:var(--ui-bg-elevated);border-radius:8px}
.editor fieldset,.editor label:not(.flags label){display:flex;flex-direction:column;gap:.45rem;min-width:0}
.flags{gap:1.1rem}
.flags label{white-space:nowrap}
</style>
