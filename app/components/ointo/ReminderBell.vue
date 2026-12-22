<script setup lang="ts">
import {computed,onMounted,onBeforeUnmount,ref,watch} from 'vue'
import type {PersonalNotice} from '~~/shared/ointo-reminders'
import {displayRegistryDate as fmt} from '~~/shared/ointo-registry'
import LoanBell from './LoanBell.vue'
import Modal from '../work/Modal.vue'
const {preferences,ready}=useUserPreferences()
const muted=computed(()=>ready.value && preferences.value.notifications.oitoBell===false)
const opened=ref(false),list=ref<PersonalNotice[]>([]),failed=ref(false),saving=ref(false)
const count=computed(()=>list.value.filter(x=>x.unread).length)
let timer:ReturnType<typeof setInterval>,ticket=0
async function load(){
  if(muted.value||document.hidden||saving.value)return
  const n=++ticket
  try{
    const result=await $fetch<PersonalNotice[]>('/api/ointo/reminders',{retry:0})
    if(n===ticket){list.value=result;failed.value=false}
  }catch{if(n===ticket){list.value=[];failed.value=true}}
}
async function mark(entry:PersonalNotice){
  if(saving.value)return
  ++ticket;saving.value=true
  try{
    await $fetch('/api/ointo/reminders/read',{method:'POST',headers:{'x-oito-inbox':'1'},body:{id:entry.id},retry:0})
    entry.unread=false;failed.value=false
  }catch{failed.value=true}
  finally{saving.value=false}
}
watch(muted,off=>{
  if(off){++ticket;opened.value=false;list.value=[]}
  else void load()
})
function show(){opened.value=true;void load()}
onMounted(()=>{void load();timer=setInterval(load,300000);document.addEventListener('visibilitychange',load)})
onBeforeUnmount(()=>{++ticket;clearInterval(timer);document.removeEventListener('visibilitychange',load)})
</script>
<template>
  <LoanBell/>
  <button type="button" v-if="list.length" class="oito-bell" title="Метрология · напоминания" :aria-label="'Метрология. Непрочитанных сводок '+count" @click="show">
    <Icon name="lucide:bell" aria-hidden="true"/><b v-if="count">{{ count }}</b>
  </button>
  <Modal grey-header v-if="opened" title="Метрология" subtitle="Личные напоминания за 30 дней" icon="lucide:bell" @close="opened=false">
    <p v-if="failed" class="work-error" role="alert">Не удалось обновить напоминания.</p>
    <p v-else-if="!list.length">Актуальных напоминаний нет.</p>
    <article class="digest" v-for="entry of list" :key="entry.id">
      <h3><i v-if="entry.unread"/>{{ fmt(entry.day) }} · Графиков — {{ entry.items.length }}</h3>
      <div class="digest-row" v-for="item of entry.items.slice(0,4)" :key="item.id">
        <span>{{ fmt(item.due) }}</span><span>{{ item.type }} · {{ item.name }}<small>{{ item.code }}</small></span>
      </div>
      <p v-if="entry.items.length>4">Ещё {{ entry.items.length-4 }} в сводке</p>
      <div class="digest-actions">
        <NuxtLink :to="{path:'/departments/ointo',query:{module:'metrology',notice:entry.id}}" @click="opened=false">Открыть сводку</NuxtLink>
        <button v-if="entry.unread" type="button" :disabled="saving" @click="mark(entry)">Отметить прочитанным</button>
      </div>
    </article>
    <template #footer><NuxtLink class="notice-settings" to="/profile?tab=notifications" @click="opened=false">Настроить</NuxtLink><button type="button" @click="load">Обновить</button><button type="button" @click="opened=false">Закрыть</button></template>
  </Modal>
</template>
<style scoped>
.notice-settings{margin-right:auto;text-decoration:underline}.oito-bell{position:relative;display:grid;place-items:center;flex:none;width:34px;height:34px;border:1px solid #a6bed4;background:#f2f8fc;color:#1e456d;border-radius:6px;font-size:19px;cursor:pointer}
.oito-bell b{position:absolute;top:-6px;right:-7px;background:#bb283a;border:1px solid white;color:white;line-height:17px;font-size:11px;border-radius:12px;min-width:19px;padding:0 4px}
.digest{padding:12px 0;border-bottom:1px solid var(--work-line)}
.digest h3,.digest-actions{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.digest h3 i{width:8px;height:8px;border-radius:50%;background:#2184e4}
.digest-row{display:grid;grid-template-columns:90px 1fr;gap:8px;padding:8px 0;overflow-wrap:anywhere}
.digest-row small{display:block;color:var(--work-muted)}
.digest-actions{justify-content:space-between}.digest a{color:var(--work-accent);text-decoration:underline}
</style>
