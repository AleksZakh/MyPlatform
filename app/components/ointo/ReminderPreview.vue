<script setup lang="ts">
import {computed,onMounted,ref} from 'vue'
import {states,type ReminderPreview} from '~~/shared/ointo-reminders'
import {moscowDay} from '~~/shared/ointo-metrology'
import {displayRegistryDate as fmt} from '~~/shared/ointo-registry'
import Modal from '../work/Modal.vue'
const emit=defineEmits<{close:[]}>()
const today=moscowDay(),day=ref(today),loading=ref(false),message=ref(''),plan=ref<ReminderPreview>()
const roles:Record<string,string>={both:'МОЛ и фактический владелец',mol:'МОЛ',holder:'Фактический владелец',team:'Выбранные сотрудники'}
const modes={preview:'Предпросмотр',pilot:'Пилот',live:'Рабочий режим'}
const planned=computed(()=>plan.value?.people.filter(x=>['PLANNED','SAVED'].includes(x.status)).length||0)
async function load(){
  message.value='';loading.value=true;plan.value=undefined
  try{plan.value=await $fetch<ReminderPreview>('/api/ointo/reminders/preview',{query:{day:day.value},retry:0})}
  catch(e:any){message.value=e?.response?.status===400?'Выберите сегодняшнюю дату или дату в ближайшие 365 дней.':'Проверка недоступна. Проверьте миграцию, права и настройки уведомлений.'}
  finally{loading.value=false}
}
onMounted(load)
</script>
<template>
<Modal grey-header title="Метрология · напоминания" subtitle="Предварительная проверка без отправки" icon="lucide:bell" wide expandable @close="emit('close')">
  <section class="preview">
    <form @submit.prevent="load">
      <label>Дата уведомления<input type="date" required :min="today" v-model="day" :disabled="loading" @input="plan=undefined"/></label>
      <button :disabled="loading" class="work-primary">{{ loading?'Проверка…':'Проверить' }}</button>
      <span v-if="plan" class="mode">{{ modes[plan.mode] }} · {{ String(plan.hour).padStart(2,'0') }}:00 мск</span>
    </form>
    <p v-if="message" class="work-error" role="alert">{{ message }}</p>
    <template v-if="plan">
      <div class="stats">
        <div>Попало в план<b>{{ plan.due }}</b></div><div>Получателей<b>{{ planned }}</b></div>
        <div>Без получателя<b>{{ plan.missing }}</b></div><div>Просроченных вне плана<b>{{ plan.past }}</b></div>
      </div>
      <p>{{ roles[plan.scope] }}{{ plan.extra?' · В списке сотрудников '+plan.extra:'' }}. Дней до срока — {{ plan.offsets.map(n=>n||'в день срока').join(', ') }}.</p>
      <p>Почта {{ !plan.mail?'выключена':plan.smtp?'включена':'недоступна' }}. {{ plan.smtp?'SMTP и адрес портала указаны.':'Проверьте SMTP и NUXT_SITE_URL.' }} Проверка не подключается к почтовому серверу.</p>
      <p class="work-muted">Расчёт на {{ fmt(plan.day) }} по текущим назначениям. Исключено получателей — {{ plan.excluded }}. Не удалось проверить — {{ plan.unverified }}.</p>
      <p v-if="!plan.people.length">На выбранную дату получателей нет.</p>
      <template v-else>
        <h3>Получатели и примеры сводок</h3>
        <details v-for="person of plan.people" :key="person.name">
          <summary><span>{{ person.name }}</span><span>Графиков — {{person.count}}</span><span>{{ states[person.status] }}<small v-if="['PLANNED','SAVED','MUTED'].includes(person.status)" style="display:block">{{ person.bell?'В Space включено':'В Space отключено' }}</small></span><span>{{ person.mail?'Почта · '+states[person.mail]:'—' }}</span></summary>
          <pre>{{ person.example }}</pre>
        </details>
      </template>
    </template>
  </section>
  <template #footer><button type="button" @click="emit('close')">Закрыть</button></template>
</Modal>
</template>
<style scoped>
.preview form{display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap}.preview form input{height:37px}
.mode{margin-left:auto;padding:7px 12px;background:var(--work-bg);border-radius:6px}
.preview .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin:15px 0}
.stats div{background:color-mix(in srgb,var(--work-accent) 6%,var(--work-panel));padding:12px;border:1px solid var(--work-line);border-radius:7px}
.stats b{display:block;font-size:23px}.preview h3{margin:16px 0 9px}.preview summary{display:grid;grid-template-columns:2fr 1fr 1fr 1.25fr;gap:10px;border-top:1px solid var(--work-line);padding:12px 6px;cursor:pointer;overflow-wrap:anywhere}
.preview summary :first-child{color:var(--work-accent)}.preview summary :first-child:before{content:'▸ ';font-weight:bold}.preview details[open] summary :first-child:before{content:'▾ '}
.preview pre{font:inherit;white-space:pre-wrap;overflow-wrap:anywhere;background:var(--work-bg);padding:12px;margin:0}
@media(max-width:720px){.preview summary{grid-template-columns:1fr 1fr}}
</style>
