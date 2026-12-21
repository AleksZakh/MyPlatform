<script setup lang="ts">
import type { ReviewLookup, ReviewOption } from '~~/shared/lab-reviewed-documents/create';
const props=defineProps<{label:string;kind:ReviewLookup;modelValue:ReviewOption|null;filters?:Record<string,number|undefined>;hints?:boolean;disabled?:boolean;validationError?:string}>();
const emit=defineEmits<{ 'update:modelValue':[ReviewOption|null] }>();
const open=ref(false),query=ref(''),rows=ref<ReviewOption[]>([]),page=ref(1),hasNext=ref(false),all=ref(false),filtered=ref(false),busy=ref(false),error=ref('');let generation=0;
const message=(e:any)=>e?.data?.data?.message||e?.data?.message||e?.message||'Не удалось загрузить список.';
async function load(p=1){const g=++generation;busy.value=true;error.value='';rows.value=[];try{const r=await $fetch<{rows:ReviewOption[];hasNext:boolean;filtered:boolean}>('/api/lab/reviewed-documents/options',{query:{kind:props.kind,search:query.value,page:p,all:all.value?'1':'0',...props.filters},retry:0});if(g!==generation)return;rows.value=r.rows;page.value=p;hasNext.value=r.hasNext;filtered.value=r.filtered;}catch(e){if(g===generation){error.value=message(e);hasNext.value=false;}}finally{if(g===generation)busy.value=false;}}
function close(){open.value=false;generation++;busy.value=false;}
function toggle(){if(open.value){close();return;}open.value=true;query.value='';all.value=false;void load();}
function choose(r:ReviewOption|null){emit('update:modelValue',r);close();}
watch(()=>JSON.stringify(props.filters||{}),()=>{if(open.value)close();});
watch(()=>props.disabled,v=>{if(v)close()});onBeforeUnmount(close);
</script>
<template>
  <div class="rrd-lookup">
    <label class="rrd-label">{{ label }}</label>
    <div class="rrd-lookup-bar"><button class="rrd-choice" type="button" :title="modelValue?.name" :class="{'rrd-object-choice':kind==='objects'}" :disabled="disabled" :aria-expanded="open" :aria-invalid="!!validationError" @click="toggle"><span>{{ modelValue?.name || 'Выберите значение' }}</span><Icon name="lucide:chevron-down" size="16" /></button><UButton v-if="modelValue" :disabled="disabled" icon="lucide:x" color="neutral" variant="outline" size="sm" aria-label="Очистить значение" @click="choose(null)" /></div>
    <p v-if="validationError" class="rrd-lookup-error">{{ validationError }}</p>
    <div v-if="open" class="rrd-options">
      <div class="rrd-lookup-bar"><input v-model="query" placeholder="Поиск…" :aria-label="`Поиск: ${label}`" @keydown.enter.prevent="load(1)"/><UButton size="sm" icon="lucide:search" :disabled="busy" @click="load(1)">Найти</UButton></div>
      <label v-if="hints" class="rrd-check"><input v-model="all" type="checkbox" @change="load(1)"/> Показать все</label>
      <p v-if="filtered" class="rrd-muted">Подбор по истории реестра и настройкам объекта.</p>
      <p v-if="hints&&!filtered&&!all&&!busy&&!error" class="rrd-muted">Нет точных совпадений. Показан общий список.</p>
      <p v-if="busy" role="status">Загрузка…</p><p v-else-if="error" role="alert" class="text-red-600">{{ error }}</p>
      <div v-else class="rrd-option-list"><button v-for="r in rows" :key="r.id" type="button" @click="choose(r)">{{ r.name }} <small v-if="r.hint" class="rrd-muted"> · {{ r.hint }}</small></button><p v-if="!rows.length" class="rrd-muted">Нет подходящих позиций.</p></div>
      <div class="rrd-lookup-bar"><UButton size="xs" color="neutral" variant="outline" :disabled="busy||page<=1" @click="load(page-1)">Назад</UButton><span class="rrd-muted">{{ page }}</span><UButton size="xs" color="neutral" variant="outline" :disabled="busy||!hasNext" @click="load(page+1)">Вперёд</UButton><UButton size="xs" color="neutral" variant="ghost" @click="close">Закрыть</UButton></div>
    </div>
  </div>
</template>
<style scoped>
.rrd-lookup{min-width:0;display:flex;flex-direction:column;gap:3px}.rrd-label{font-size:12px;font-weight:500}.rrd-lookup-bar{display:flex;gap:5px;align-items:center}.rrd-choice,.rrd-options input:not([type=checkbox]){flex:1;min-width:0;width:100%;border:1px solid var(--space-erg-line,var(--ui-border));border-radius:5px;background:var(--space-erg-panel,var(--ui-bg));padding:7px 9px;color:inherit;font:inherit}.rrd-choice{display:flex;justify-content:space-between;align-items:center;text-align:left;gap:5px;font-size:13px;min-height:34px}.rrd-choice>span:first-child{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rrd-choice>:last-child{flex-shrink:0}
.rrd-object-choice{box-sizing:border-box;height:36px}.rrd-options{border:1px solid var(--space-erg-line,var(--ui-border));background:var(--space-erg-raised,var(--ui-bg-elevated));padding:7px;border-radius:5px;display:flex;flex-direction:column;gap:5px}.rrd-option-list{max-height:180px;overflow:auto}.rrd-option-list button{width:100%;text-align:left;padding:6px;border-bottom:1px solid var(--space-erg-line,var(--ui-border));font-size:12px}.rrd-option-list button:hover{background:var(--ui-bg-accented)}.rrd-check,.rrd-muted{font-size:12px;color:var(--space-erg-muted,var(--ui-text-muted))}
.rrd-choice[aria-invalid="true"]{border-color:var(--ui-error,#dc2626);box-shadow:0 0 0 1px var(--ui-error,#dc2626)}.rrd-lookup-error{font-size:12px;color:var(--ui-error,#dc2626);font-weight:500}
</style>
