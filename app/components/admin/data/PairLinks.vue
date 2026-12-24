<script setup lang="ts">
import {computed,ref,onBeforeUnmount} from 'vue'
import type {Source,Card,LinkCount} from '~~/shared/data-admin/types'
const props=defineProps<{source:Source;left:Card;right:Card}>()
const plan=computed(()=>props.source.links)
const picked=ref<string[]>([]),rows=ref<LinkCount[]>([]),loading=ref(false),issue=ref('')
const controller=new AbortController()
onBeforeUnmount(()=>controller.abort())
async function inspect(){
  if(loading.value||(!plan.value?.auto&&!picked.value.length))return
  loading.value=true;issue.value='';rows.value=[]
  try{
    rows.value=await $fetch<LinkCount[]>('/api/admin/data/links',{method:'POST',headers:{'x-space-merge':'1'},
      body:{scope:props.source.key,a:props.left.id,b:props.right.id,first:props.left.version,second:props.right.version,
        targets:plan.value?.auto?[]:picked.value},retry:0,signal:controller.signal})
  }catch(e){
    issue.value=(e as {data?:{data?:{message?:string}}}).data?.data?.message||'Не удалось проверить связи. Обновите данные.'
  }finally{loading.value=false}
}
</script>
<template>
  <div class="links">
    <strong>Прямые связи пары</strong>
    <small v-if="!plan?.targets.length">Для этого источника прямых связей со справочниками не зарегистрировано.</small>
    <template v-else>
      <small v-if="plan.auto">Область определена автоматически · {{source.unit}} · {{plan.targets.length}} справочников и реестров</small>
      <fieldset v-else :disabled="loading">
        <legend>С какими справочниками проверять связи</legend>
        <label v-for="t in plan.targets" :key="t.key"><input type="checkbox" v-model="picked" :value="t.key" @change="rows=[]"/>{{t.unit}} · {{t.label}}</label>
      </fieldset>
      <button type="button" :disabled="loading||(!plan.auto&&!picked.length)" @click="inspect">{{loading?'Проверяем…':'Проверить связи пары'}}</button>
      <small v-if="issue" role="alert">{{issue}}</small>
      <template v-if="rows.length">
        <table><thead><tr><th>Источник</th><th>А</th><th>Б</th></tr></thead><tbody>
          <tr v-for="r in rows" :key="r.key"><td>{{r.label}}</td><td>{{r.left}}</td><td>{{r.right}}</td></tr>
        </tbody></table>
        <small>Показано число прямых связей, включая разные роли одной записи. При слиянии все обязательные проверки выполняются отдельно.</small>
      </template>
    </template>
  </div>
</template>
<style scoped>
.links{margin:10px 12px;padding:12px;display:grid;gap:8px;border:1px solid var(--line);border-radius:8px;font-size:13px}
small{color:var(--quiet);font-size:12px}
fieldset{display:grid;gap:6px;max-height:210px;overflow:auto}
legend{padding:0 0 7px}
label{display:flex;align-items:center;gap:6px}
input{accent-color:var(--blue)}
button{border:1px solid var(--line);border-radius:6px;padding:6px;color:var(--blue);cursor:pointer;font-weight:600}
button:disabled{opacity:.55}
table{width:100%;font-size:12px;font-variant-numeric:tabular-nums}
td,th{text-align:right;border-bottom:1px solid var(--line);padding:5px}
td:first-child,th:first-child{text-align:left;overflow-wrap:anywhere}
</style>
