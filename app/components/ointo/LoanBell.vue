<script setup lang="ts">
import {computed,onBeforeUnmount,onMounted,ref,watch} from 'vue'
import Modal from '../work/Modal.vue'
import {displayRegistryDate as fmt} from '~~/shared/ointo-registry'
import {dueHint,type LoanNotice} from '~~/shared/ointo-returns'
const {ready,preferences}=useUserPreferences()
const enabled=computed(()=>ready.value&&preferences.value.notifications.oitoLoanBell!==false)
const docs=ref<LoanNotice[]>([]),opened=ref(false),failed=ref(false)
let timer:ReturnType<typeof setInterval>,generation=0
async function refresh(){
  if(!enabled.value||document.hidden)return
  const stamp=++generation
  try{
    const rows=await $fetch<LoanNotice[]>('/api/ointo/issues/reminders',{retry:0})
    if(stamp===generation){
      docs.value=Array.isArray(rows)?rows:[]
      failed.value=false
    }
  }catch{
    if(stamp===generation){failed.value=true;docs.value=[]}
  }
}
watch(enabled,value=>{
  if(value)void refresh()
  else{++generation;opened.value=false;docs.value=[]}
})
onMounted(()=>{
  void refresh()
  timer=setInterval(refresh,300000)
  window.addEventListener('oito-loans-changed',refresh)
  document.addEventListener('visibilitychange',refresh)
})
onBeforeUnmount(()=>{
  ++generation;clearInterval(timer)
  window.removeEventListener('oito-loans-changed',refresh)
  document.removeEventListener('visibilitychange',refresh)
})
</script>
<template>
  <button type="button" v-if="docs.length" class="loan-bell" title="Сроки возврата оборудования" :aria-label="'Возврат оборудования. Выдач '+docs.length" @click="opened=true;refresh()">
    <Icon name="lucide:clock-3" aria-hidden="true"/><b>{{ docs.length }}</b>
  </button>
  <Modal v-if="opened" grey-header expandable title="Возврат оборудования" subtitle="Ваши выдачи со сроком в ближайшие семь дней, сегодня или ранее" @close="opened=false">
    <p v-if="failed" role="alert">Не удалось обновить сроки. Повторите запрос.</p>
    <p v-else-if="!docs.length">Нет ближайших или просроченных возвратов.</p>
    <article v-for="n in docs" :key="n.issueId" class="loan">
      <strong>{{ fmt(n.due) }} · {{ dueHint(n.due,n.today) }}</strong>
      <div v-for="(title,index) in n.examples" :key="index">{{ title }}</div>
      <small v-if="n.count>n.examples.length">Ещё {{ n.count-n.examples.length }}</small>
      <NuxtLink :to="{path:'/departments/ointo',query:{module:'issue',loan:String(n.issueId)}}" @click="opened=false">Открыть выдачу № {{ n.issueId }}</NuxtLink>
    </article>
    <template #footer><NuxtLink class="settings" to="/profile?tab=notifications" @click="opened=false">Настроить</NuxtLink>
      <button @click="refresh()">Обновить</button><button @click="opened=false">Закрыть</button></template>
  </Modal>
</template>
<style scoped>
.loan-bell{position:relative;display:grid;place-items:center;flex:none;width:34px;height:34px;background:#f2f8fc;color:#234669;border:1px solid #a6bed4;border-radius:6px;cursor:pointer;font-size:19px}
.loan-bell b{position:absolute;top:-6px;right:-6px;padding:0 4px;min-width:18px;font-size:11px;line-height:18px;color:white;background:#a94216;border-radius:12px}
.loan{display:grid;gap:6px;padding:14px 0;overflow-wrap:anywhere;border-bottom:1px solid var(--work-line)}
.loan a,.settings{color:var(--work-accent);text-decoration:underline}.settings{margin-right:auto}
</style>
