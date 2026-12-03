<script setup lang="ts">
import { ref, watch, onMounted, onBeforeUnmount } from 'vue';
import type { OintoReference } from '~~/shared/ointo-dictionaries';
import type { RegistryRefKind } from '~~/shared/ointo-registry';
const props=defineProps<{kind:'types'|'units'|'locations'|'manufacturers'|RegistryRefKind;source?:'registry';modelValue:number|null;currentName?:string|null;label:string;required?:boolean;disabled?:boolean;excludeId?:number|null}>();
const emit=defineEmits<{'update:modelValue':[value:number|null]}>();
const search=ref(''),page=ref(1),total=ref(0),items=ref<OintoReference[]>([]),busy=ref(false),error=ref('');
const selected=ref<OintoReference|null>(props.modelValue ? {id:props.modelValue,name:props.currentName||`#${props.modelValue}`,isActive:true}:null);
let generation=0, timer:ReturnType<typeof setTimeout>|undefined;
async function load(){const g=++generation;busy.value=true;error.value='';try{const r=await $fetch<{data:OintoReference[];total:number}>((props.source==='registry'?`/api/ointo/registry/references/${props.kind}`:`/api/ointo/dictionaries/${props.kind}`),{query:{q:search.value,page:String(page.value)}});if(g!==generation)return;items.value=r.data.filter(i=>i.id!==props.excludeId);total.value=r.total;}catch(e:any){if(g!==generation)return;items.value=[];total.value=0;error.value=e?.statusCode===403||e?.response?.status===403?'Нет доступа к справочнику.':'Не удалось загрузить справочник.';}finally{if(g===generation)busy.value=false;}}
watch(search,()=>{page.value=1;++generation;items.value=[];clearTimeout(timer);timer=setTimeout(load,250);});
function select(event:Event){const id=Number((event.target as HTMLSelectElement).value)||null;selected.value=items.value.find(x=>x.id===id)||((selected.value?.id===id)?selected.value:null);emit('update:modelValue',id);}
onMounted(load);onBeforeUnmount(()=>{++generation;clearTimeout(timer);});
</script>
<template>
  <div class="ointo-ref">
    <label>{{ label }}<input v-if="!disabled" v-model="search" type="search" maxlength="200" :placeholder="`Поиск: ${label.toLowerCase()}`" /></label>
    <select :aria-label="label" :value="modelValue ?? ''" :required="required" :disabled="disabled" @change="select">
      <option value="" :disabled="required">{{ required?'Выберите значение':'Не указано' }}</option>
      <option v-if="selected && !items.some(i=>i.id===selected?.id)" :value="selected.id">{{ selected.name }}</option>
      <option v-for="item in items" :key="item.id" :value="item.id">{{ item.name }}{{ item.code ? ` (${item.code})` : '' }}</option>
    </select>
    <div v-if="!disabled" class="work-actions ointo-ref-pages"><small v-if="error" class="work-danger">{{ error }}</small><small v-else-if="busy" class="work-muted">Загрузка…</small><template v-else-if="total>50"><button type="button" :disabled="page<=1" @click="page--;load()">‹</button><small>{{ page }} / {{ Math.ceil(total/50) }}</small><button type="button" :disabled="page*50>=total" @click="page++;load()">›</button></template></div>
  </div>
</template>
<style scoped>.ointo-ref{display:grid;gap:4px;min-width:0}.ointo-ref-pages{font-size:12px}.ointo-ref-pages button{padding:1px 7px}</style>
