<script setup lang="ts">
import type {RegistryChoiceField,RegistryFilterOption} from '~~/shared/lab-reviewed-documents/registry';
const props=defineProps<{field:RegistryChoiceField;label:string;modelValue:string;choice?:string}>();
const emit=defineEmits<{'update:modelValue':[string];'update:choice':[string];apply:[]}>();
const open=ref(false),query=ref(''),rows=ref<RegistryFilterOption[]>([]),page=ref(1),hasNext=ref(false),busy=ref(false),error=ref(''),warning=ref(''),source=ref<'reference'|'text'>('reference');let generation=0;
const dual=computed(()=>props.field==='basis'||props.field==='layer'||props.field==='reviewers');
function message(e:any){return e?.data?.data?.message||e?.data?.message||e?.message||'Не удалось загрузить значения.';}
async function load(p=1){const g=++generation;busy.value=true;error.value='';warning.value='';rows.value=[];hasNext.value=false;try{const result=await $fetch<{rows:RegistryFilterOption[];hasNext:boolean;warning?:string}>('/api/lab/reviewed-documents/filter-options',{query:{field:props.field,search:query.value,page:p,source:source.value},retry:0});if(g!==generation)return;rows.value=result.rows;hasNext.value=result.hasNext;page.value=p;warning.value=result.warning||'';}catch(e){if(g===generation)error.value=message(e);}finally{if(g===generation)busy.value=false;}}
watch(open,v=>{if(v){query.value=props.choice?'':props.modelValue.slice(0,200);source.value=(props.choice?.startsWith('text:')||props.choice?.startsWith('history:'))&&dual.value?'text':'reference';page.value=1;void load();}else{generation++;busy.value=false;rows.value=[];}});
function changeSource(s:'reference'|'text'){if(source.value===s)return;source.value=s;void load();}
function input(e:Event){emit('update:choice','');emit('update:modelValue',(e.target as HTMLInputElement).value.slice(0,200));}
function choose(o:RegistryFilterOption){emit('update:modelValue',o.label);emit('update:choice',o.value);open.value=false;}
function clear(){emit('update:choice','');emit('update:modelValue','');open.value=false;}
onBeforeUnmount(()=>{generation++;});
</script>
<template>
  <div class="filter-select">
    <label :for="`rrd-filter-${field}`">{{label}}</label>
    <div class="filter-select-bar">
      <input :id="`rrd-filter-${field}`" :value="modelValue" :title="modelValue" :maxlength="choice?undefined:200" :placeholder="'Содержит… или список'" :class="{'filter-selected':!!choice}" @input="input" @keydown.enter.prevent="emit('apply')"/>
      <UPopover v-model:open="open" :content="{side:'bottom',align:'start',sideOffset:4}" :ui="{content:'z-[100]'}">
        <UButton type="button" color="neutral" variant="outline" size="sm" icon="lucide:chevron-down" :aria-label="`Список: ${label}`" :aria-expanded="open"/>
        <template #content>
          <div class="filter-options" :aria-label="`Значения: ${label}`">
            <div v-if="dual" class="filter-option-tools"><UButton type="button" size="xs" :variant="source==='reference'?'solid':'outline'" @click="changeSource('reference')">{{field==='basis'?'Договоры':field==='reviewers'?'Сотрудники':'Справочник'}}</UButton><UButton type="button" size="xs" :variant="source==='text'?'solid':'outline'" @click="changeSource('text')">{{field==='basis'?'Гарантийные письма':field==='reviewers'?'Без учётной записи':'Ручной ввод'}}</UButton></div>
            <form class="filter-option-tools" @submit.prevent="load(1)"><input v-model="query" maxlength="200" :aria-label="`Поиск в списке: ${label}`" placeholder="Поиск…"/><UButton type="submit" size="sm" icon="lucide:search" :disabled="busy">Найти</UButton></form>
            <p v-if="warning" class="filter-option-hint" role="status">{{warning}}</p><p v-if="busy" role="status">Загрузка…</p><p v-else-if="error" role="alert" class="text-red-600 dark:text-red-400">{{error}}</p>
            <div v-else class="filter-option-list"><button v-for="o in rows" :key="o.value" type="button" :class="{'filter-option-selected':choice===o.value}" @click="choose(o)">{{o.label}}</button><p v-if="!rows.length">Нет подходящих значений.</p></div>
            <div class="filter-option-tools"><UButton type="button" size="xs" variant="outline" color="neutral" :disabled="busy||page<=1" @click="load(page-1)">Назад</UButton><span>{{page}}</span><UButton type="button" size="xs" variant="outline" color="neutral" :disabled="busy||!hasNext" @click="load(page+1)">Вперёд</UButton><UButton type="button" size="xs" variant="ghost" color="neutral" class="ml-auto" @click="open=false">Закрыть</UButton></div>
            <p class="filter-option-hint">Выбор из списка — точное значение. Ручной ввод — поиск по части текста.</p>
          </div>
        </template>
      </UPopover>
      <UButton v-if="modelValue||choice" type="button" size="xs" color="neutral" variant="ghost" icon="lucide:x" :aria-label="`Очистить: ${label}`" @click="clear"/>
    </div>
  </div>
</template>
<style scoped>
.filter-select{display:flex;flex-direction:column;gap:3px;min-width:0;font-size:12px}.filter-select-bar,.filter-option-tools{display:flex;align-items:center;gap:4px;min-width:0}.filter-select-bar input,.filter-options input{width:100%;min-width:0;flex:1;border:1px solid var(--space-erg-line,var(--ui-border));background:var(--space-erg-panel,var(--ui-bg));color:inherit;border-radius:5px;padding:6px 8px;font-size:12px;min-height:30px}.filter-select-bar .filter-selected{border-color:var(--ui-primary)}.filter-options{width:min(440px,calc(100vw - 32px));display:flex;flex-direction:column;gap:7px;padding:10px;font-size:12px;color:var(--space-erg-text,var(--ui-text));background:var(--space-erg-panel,var(--ui-bg))}.filter-option-list{max-height:min(270px,38vh);overflow:auto}.filter-option-list button{display:block;width:100%;padding:6px 8px;border-bottom:1px solid var(--ui-border);text-align:left;white-space:normal;overflow-wrap:anywhere}.filter-option-list button:hover,.filter-option-selected{background:var(--ui-bg-accented)}.filter-option-hint{color:var(--ui-text-muted)}
</style>
