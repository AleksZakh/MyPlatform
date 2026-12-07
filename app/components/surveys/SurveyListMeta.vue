<script setup lang="ts">
import { computed } from 'vue';
import { moscowInput, type SurveyCard } from '~~/shared/utils/space-surveys';
const props=defineProps<{survey:SurveyCard}>();
const labels:Record<string,string>={DRAFT:'Черновик',TEMPLATE:'Шаблон',OPEN:'Выполняется',SCHEDULED:'Запланирован',CLOSED:'Завершён'};
const label=computed(()=>labels[props.survey.state]||props.survey.state);
const date=(value:string|null)=>moscowInput(value)||'Не задана';
</script>
<template>
 <span class="sv-run-meta" aria-label="Сведения об опросе">
  <span class="sv-run-status" :data-state="survey.state"><span class="sv-run-dot" aria-hidden="true"/>{{label}}</span>
  <span class="sv-run-author"><b>Автор:</b> {{survey.authorName||'Автор не указан'}}</span>
  <span><b>Начало:</b> {{date(survey.startAt)}}</span>
  <span><b>Окончание:</b> {{date(survey.endAt)}}</span>
  <small class="sv-run-zone">МСК</small>
 </span>
</template>
<style scoped>
.sv-run-meta{display:flex;align-items:center;flex-wrap:wrap;gap:5px 14px;font-size:.78rem;line-height:1.45;color:var(--sv-text);min-width:0;margin-top:5px;overflow-wrap:anywhere}
.sv-run-meta b{font-weight:600;color:var(--sv-muted)}
.sv-run-status{display:inline-flex;align-items:center;gap:5px;padding:2px 7px;border:1px solid var(--sv-line);border-radius:4px;background:var(--sv-select);font-weight:650;white-space:normal}
.sv-run-dot{width:7px;height:7px;border-radius:50%;background:currentColor;flex:none}
.sv-run-status[data-state="OPEN"] .sv-run-dot{background:#38915a}
.sv-run-status[data-state="SCHEDULED"] .sv-run-dot{background:#c18424}
.sv-run-status[data-state="CLOSED"] .sv-run-dot{background:#718398}
.sv-run-zone{color:var(--sv-muted)}
</style>
