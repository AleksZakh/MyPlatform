<script setup lang="ts">
import {CalendarDate,parseDate} from '@internationalized/date';
import {normalizeReviewDate} from '~~/shared/lab-reviewed-documents/date';
const props=defineProps<{label:string;modelValue:string}>();
const emit=defineEmits<{'update:modelValue':[string];apply:[]}>();
const open=ref(false);
const parsed=computed(()=>normalizeReviewDate(props.modelValue,0));
const calendarDate=computed(()=>parsed.value?parseDate(parsed.value.iso):undefined);
function pick(value:unknown){if(!(value instanceof CalendarDate))return;emit('update:modelValue',value.toString().split('-').reverse().join('.'));open.value=false;}
function normalize(){if(parsed.value)emit('update:modelValue',parsed.value.display);}
function input(e:Event){emit('update:modelValue',(e.target as HTMLInputElement).value);}
</script>
<template>
  <div class="filter-date">
    <label :for="`rrd-filter-${label.endsWith(' с')?'from':'to'}`">{{label}}</label>
    <div class="filter-date-bar">
      <input :id="`rrd-filter-${label.endsWith(' с')?'from':'to'}`" :value="modelValue" placeholder="ДД.ММ.ГГГГ" maxlength="10" :aria-invalid="!!modelValue&&!parsed" @input="input" @blur="normalize" @keydown.enter.prevent="emit('apply')"/>
      <UPopover v-model:open="open" :content="{side:'bottom',align:'start',sideOffset:4}" :ui="{content:'z-[100] p-2'}">
        <UButton type="button" color="neutral" variant="outline" size="sm" icon="lucide:calendar-days" :aria-label="`Календарь: ${label}`" :aria-expanded="open"/>
        <template #content><UCalendar :model-value="calendarDate" @update:model-value="pick"/><UButton v-if="modelValue" type="button" size="sm" color="neutral" variant="ghost" block @click="emit('update:modelValue','');open=false">Очистить дату</UButton></template>
      </UPopover>
      <UButton v-if="modelValue" type="button" size="xs" color="neutral" variant="ghost" icon="lucide:x" :aria-label="`Очистить: ${label}`" @click="emit('update:modelValue','')"/>
    </div>
  </div>
</template>
<style scoped>
.filter-date{display:flex;flex-direction:column;gap:3px;min-width:0;font-size:12px}.filter-date-bar{display:flex;align-items:center;gap:3px;min-width:0}.filter-date-bar input{width:100%;min-width:0;flex:1;border:1px solid var(--space-erg-line,var(--ui-border));background:var(--space-erg-panel,var(--ui-bg));color:inherit;border-radius:5px;padding:6px 8px;font-size:12px;min-height:30px}.filter-date-bar input[aria-invalid=true]{border-color:#dc2626}
</style>
