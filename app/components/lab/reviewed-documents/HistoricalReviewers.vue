<script setup lang="ts">
import {useReviewFeedback} from './reviewFeedback'
const {errors,notices}=useReviewFeedback()
import ReviewSelect from './ReviewSelect.vue'
import { shortName } from '~~/shared/lab-reviewed-documents/registry';

type Reviewer={id:number;name:string;count:number}
type Account={id:number;fullName:string|null;login:string|null}
type Result={rows:Reviewer[];candidates:Account[];more:boolean}
const endpoint='/api/lab/reviewed-documents/historical-reviewers'
const catalog=ref<Result|null>(null), item=ref<number|null>(null), account=ref<number|null>(null)
const query=ref(''), busy=ref(false), error=ref(''), success=ref(''), searched=ref(false)
const author=computed(()=>catalog.value?.rows.find(r=>r.id===item.value))
const person=computed(()=>catalog.value?.candidates.find(r=>r.id===account.value))
const label=(u:Account)=>[u.fullName?shortName(u.fullName):null,u.login,'ID '+u.id].filter(Boolean).join(' · ')
const message=(e:any)=>e?.data?.data?.message||e?.data?.message||'Не удалось получить ответ. Обновите список.'
function clearCandidates(){
  account.value=null
  searched.value=false
  if(catalog.value)catalog.value.candidates=[]
}
function selectAuthor(){clearCandidates();query.value=author.value?.name.split(' ')[0]||'';error.value='';success.value=''}
async function load(search=false){
  if(busy.value)return
  busy.value=true;error.value='';clearCandidates()
  if(!search){item.value=null;query.value=''}
  try{
    catalog.value=await $fetch<Result>(endpoint,{query:{q:search?query.value.trim():''},retry:0})
    searched.value=search
  }catch(e){error.value=message(e)}
  finally{busy.value=false}
}
async function link(){
  const r=author.value,u=person.value
  if(!r||!u||busy.value)return
  if(!window.confirm(`Проверяющий «${shortName(r.name)}» — это ${label(u)}?\nБудет обновлено документов, включая архивные — ${r.count}.\nПрава доступа не изменятся.`))return
  busy.value=true;error.value='';success.value=''
  try{
    await $fetch(endpoint,{method:'POST',headers:{'x-space-rrd':'1'},body:{id:r.id,userId:u.id,count:r.count},retry:0})
    success.value=`Привязка сохранена. Обновлено документов — ${r.count}.`
    catalog.value=null
  }catch(e){error.value=message(e);return}
  finally{busy.value=false}
  await load()
}
function toggle(e:Event){if((e.target as HTMLDetailsElement).open&&!catalog.value)void load()}

errors(()=>error.value)
notices(()=>success.value)
</script>

<template>
  <details class="history-panel" @toggle="toggle">
    <summary>Проверяющие из реестра 2025 года</summary>
    <p>Можно оставить исходную подпись до выяснения личности. Привязка действует для всех документов выбранного проверяющего и сохраняет права сотрудников без изменений.</p>
    <p v-if="error" role="alert" class="text-red-600 dark:text-red-400">{{error}}</p>
    <p v-if="success" role="status">{{success}}</p>
    <div class="history-row">
      <UButton type="button" size="xs" variant="outline" color="neutral" :disabled="busy" @click="load()">Обновить список</UButton>
      <span v-if="busy">Загрузка…</span>
      <span v-else-if="catalog&&!catalog.rows.length">Нет документов без привязки.</span>
    </div>
    <template v-if="catalog?.rows.length">
      <label>Подпись в Excel
        <ReviewSelect v-model="item" class="w-full" label="Исполнитель" :disabled="busy" @change="selectAuthor"
        :items="[{value:null,label:'Выберите исполнителя'},...catalog.rows.map(r=>({value:r.id,label:shortName(r.name)+' · документов '+r.count,search:r.name}))]"/>
      </label>
      <form v-if="author" class="history-row" @submit.prevent="load(true)">
        <input v-model="query" :disabled="busy" maxlength="120" placeholder="Фамилия или логин" aria-label="Поиск сотрудника Space" @input="clearCandidates"/>
        <UButton type="submit" size="sm" :disabled="busy||query.trim().length<2">Найти в Space</UButton>
      </form>
      <p v-if="searched&&!catalog.candidates.length">Совпадений нет. Подпись из Excel сохранена.</p>
      <p v-if="searched&&catalog.more">Показаны первые 25 совпадений. Уточните запрос.</p>
      <label v-if="searched&&author&&catalog.candidates.length">Учётная запись
        <ReviewSelect v-model="account" class="w-full" label="Учётная запись" :disabled="busy"
          :items="[{value:null,label:'Сверьте имя и логин'},...catalog.candidates.map(u=>({value:u.id,label:label(u),search:u.fullName||''}))]"/>
      </label>
      <UButton v-if="person&&author" type="button" size="sm" :disabled="busy" @click="link">Привязать документы ({{author.count}})</UButton>
    </template>
  </details>
</template>

<style scoped>
.history-panel{border:1px solid var(--ui-border);border-radius:8px;padding:12px;font-size:13px}
.history-panel summary{cursor:pointer;font-weight:600}
.history-panel p,.history-panel label,.history-row{display:block;margin:10px 0}
.history-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.history-panel input,.history-panel select{min-width:0;border:1px solid var(--ui-border);border-radius:6px;padding:7px;background:var(--space-erg-panel,var(--ui-bg));color:inherit}
.history-panel select{display:block;width:100%;margin-top:4px}
.history-panel input{flex:1}
</style>
