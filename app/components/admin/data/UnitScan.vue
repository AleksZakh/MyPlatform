<script setup lang="ts">
import {ref,computed,toRaw,onBeforeUnmount} from 'vue'
import {defaults,type Source,type Snapshot,type Update,type Options} from '~~/shared/data-admin/types'
const props=defineProps<{sources:Source[];unit:string;options:Options}>()
const emit=defineEmits<{open:[key:string]}>()
type Item={key:string;count:number;matches:number;hidden:number;failed?:boolean}
const primary=computed(()=>props.sources.filter((s,i,all)=>s.unit===props.unit&&all.findIndex(r=>r.label===s.label&&r.unit===s.unit)===i))
const manual=computed(()=>props.unit==='Общие справочники')
const keys=ref<string[]>([]),busy=ref(false),result=ref<Item[]>([]),step=ref(''),progress=ref(0)
const rows=computed(()=>primary.value.filter(s=>!manual.value||keys.value.includes(s.key)))
const label=(key:string)=>props.sources.find(s=>s.key===key)?.label
let worker:Worker|undefined,controller:AbortController|undefined,finish:((r:Item|null)=>void)|undefined,revision=0
function stop(){
  ++revision;controller?.abort();worker?.terminate();finish?.(null);busy.value=false;step.value='Проверка остановлена. Показана только обработанная часть.'
}
onBeforeUnmount(stop)
async function run(){
  const runId=++revision,list=rows.value.slice()
  if(!list.length)return
  result.value=[];busy.value=true;progress.value=0
  controller=new AbortController()
  try{
    worker=new Worker(new URL('./compare.worker.ts',import.meta.url),{type:'module'})
    for(const [i,s] of list.entries()){
      step.value=s.label+' · '+(i+1)+' из '+list.length
      const data=await $fetch<Snapshot>('/api/admin/data/list',{query:{scope:s.key},signal:controller.signal,retry:0})
      if(runId!==revision)return
      const item=await new Promise<Item|null>((resolve,reject)=>{
        finish=resolve
        worker!.onerror=()=>reject(new Error())
        worker!.onmessage=({data:msg}:MessageEvent<Update>)=>{
          if('progress' in msg)progress.value=Math.round((i+msg.progress/100)/list.length*100)
          if('result' in msg)resolve({key:s.key,count:data.cards.length,matches:msg.result.groups.length,hidden:msg.result.hidden})
          if('error' in msg)resolve({key:s.key,count:data.cards.length,matches:0,hidden:0,failed:true})
        }
        worker!.postMessage({...data,kind:s.kind,options:toRaw(props.options||defaults)})
      })
      if(runId!==revision||!item)return
      result.value.push(item)
    }
    step.value='Проверка завершена. Откройте нужный справочник, чтобы посмотреть группы.'
  }catch{
    if(runId===revision)step.value='Проверка прервана. Удалось проверить '+result.value.length+' из '+list.length+'. Обновите данные.'
  }finally{
    if(runId===revision){worker?.terminate();finish=undefined;busy.value=false}
  }
}
</script>
<template>
  <div class="batch">
    <header><div>
      <h2>{{unit}} · Проверка подразделения</h2>
      <p>Сравниваем записи внутри каждой сущности отдельно по её основному полю. Применяются текущие настройки поиска.</p>
    </div>
    <button v-if="busy" @click="stop">Остановить</button>
    <button v-else :disabled="!rows.length" @click="run">Проверить справочники · {{rows.length}}</button></header>
    <div v-if="manual" class="selection">
      <strong>Выберите общие справочники для поиска</strong>
      <label v-for="s in primary" :key="s.key"><input type="checkbox" :disabled="busy" v-model="keys" :value="s.key" @change="result=[];step=''"/>{{s.label}}</label>
    </div>
    <p v-if="step" role="status">{{step}}</p>
    <progress v-if="busy" max="100" :value="progress"/>
    <table v-if="result.length"><thead><tr><th>Сущность</th><th>Записей</th><th>Групп</th><th>Скрыто пар</th><th></th></tr></thead>
      <tbody><tr v-for="r in result" :key="r.key">
        <td>{{label(r.key)}}</td><td>{{r.count}}</td><td>{{r.failed?'Уточните условия':r.matches}}</td><td>{{r.failed?'—':r.hidden}}</td>
        <td><button :disabled="busy" @click="emit('open',r.key)">Открыть</button></td>
      </tr></tbody>
    </table>
  </div>
</template>
<style scoped>
.batch{background:var(--paper);border:1px solid var(--line);border-radius:10px;padding:16px;flex:1;min-height:290px;overflow:auto}
header,.selection,label{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
header{justify-content:space-between}
h2{font-size:16px;font-weight:650}
.selection,p{margin-block:9px;color:var(--quiet)}
.selection{gap:16px;padding:14px;background:var(--soft);border-radius:7px}
button{background:var(--blue);color:var(--ui-bg);border-radius:6px;font-weight:600;padding:7px 12px;cursor:pointer}
button:disabled{opacity:.5}
table,progress{width:100%}
th,td{padding:9px;border-bottom:1px solid var(--line);text-align:right;font-variant-numeric:tabular-nums}
th{background:var(--soft)}
th:first-child,td:first-child{text-align:left}
td button{background:var(--tint);color:var(--blue);padding:5px 10px}
</style>
