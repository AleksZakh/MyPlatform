<script setup lang="ts">
import {ref,computed,onMounted,onBeforeUnmount,useId,watch,nextTick} from 'vue';
import {objectChoices,objectOptionLabel,type ObjectOption} from '~~/shared/utils/upts-pagination';
const props=withDefaults(defineProps<{items:ObjectOption[];modelValue:number|null;label?:string;emptyLabel?:string;disabled?:boolean;remote?:boolean;archived?:boolean}>(),{label:'Объект',emptyLabel:'Все доступные объекты',disabled:false});
const emit=defineEmits<{'update:modelValue':[value:number|null]}>();
const root=ref<HTMLElement|null>(null),input=ref<HTMLInputElement|null>(null),opened=ref(false),query=ref(''),active=ref(0);
const listId=useId();
const selected=computed(()=>props.items.find(x=>x.id===props.modelValue));
const remoteItems=ref<ObjectOption[]>([]),remoteTotal=ref(0),remoteBusy=ref(false),remoteError=ref('');
let timer:ReturnType<typeof setTimeout>|undefined,controller:AbortController|undefined,sequence=0;
const choices=computed(()=>props.remote?{rows:remoteItems.value,total:remoteTotal.value}:objectChoices(props.items,query.value));
watch([query,opened,()=>props.archived],()=>{
 if(!props.remote)return;const n=++sequence;clearTimeout(timer);controller?.abort();remoteItems.value=[];remoteTotal.value=0;remoteError.value='';
 if(!opened.value){remoteBusy.value=false;return;}remoteBusy.value=true;
 timer=setTimeout(async()=>{controller=new AbortController();try{
  const result=await $fetch<import('~~/shared/types/upts').UptsSnapshot>('/api/upts/registry',{query:{q:query.value,pageSize:15,archived:props.archived?'1':'0'},signal:controller.signal});
  if(n!==sequence)return;remoteItems.value=result.projects.flatMap(p=>p.upts.contracts);remoteTotal.value=result.registry?.total||0;
 }catch(e:any){if(n===sequence&&!controller?.signal.aborted)remoteError.value=e.data?.message||'Не удалось выполнить поиск.';}finally{if(n===sequence)remoteBusy.value=false;}},250);
},{flush:'sync'});
const display=computed(()=>opened.value?query.value:selected.value?objectOptionLabel(selected.value):'');
const options=computed(()=>[{id:null as number|null,label:props.emptyLabel},...choices.value.rows.map(x=>({id:x.id,label:objectOptionLabel(x)}))]);
function open(){if(props.disabled)return;query.value='';active.value=0;opened.value=true;}
function choose(id:number|null){emit('update:modelValue',id);opened.value=false;query.value='';input.value?.focus();opened.value=false;}
function outside(e:PointerEvent){if(!root.value?.contains(e.target as Node))opened.value=false;}
function blur(e:FocusEvent){if(!root.value?.contains(e.relatedTarget as Node))opened.value=false;}
function type(e:Event){query.value=(e.target as HTMLInputElement).value;opened.value=true;active.value=query.value.trim()&&choices.value.rows.length?1:0;}
async function key(e:KeyboardEvent){
 if(e.key==='Escape'){opened.value=false;e.preventDefault();return;}
 if(['ArrowDown','ArrowUp'].includes(e.key)){
  e.preventDefault();if(!opened.value){open();return;}
  active.value=Math.max(0,Math.min(options.value.length-1,active.value+(e.key==='ArrowDown'?1:-1)));
  await nextTick();document.getElementById(listId+'-'+active.value)?.scrollIntoView({block:'nearest'});
 }else if(e.key==='Enter'&&opened.value){e.preventDefault();choose(options.value[active.value]?.id??null);}
}
watch(()=>props.disabled,v=>{if(v)opened.value=false;});
watch(()=>props.modelValue,()=>{opened.value=false;query.value='';});
onMounted(()=>document.addEventListener('pointerdown',outside));
onBeforeUnmount(()=>{document.removeEventListener('pointerdown',outside);sequence++;clearTimeout(timer);controller?.abort();});
</script>
<template><div ref="root" class="upts-object-picker" @focusout="blur">
 <div class="picker-input"><input ref="input" :value="display" :disabled="disabled" :placeholder="selected?objectOptionLabel(selected):emptyLabel" :aria-label="label" role="combobox" aria-autocomplete="list" :aria-expanded="opened" :aria-controls="listId" :aria-activedescendant="opened?listId+'-'+active:undefined" autocomplete="off" @focus="open" @click="!opened&&open()" @input="type" @keydown="key" /><button v-if="modelValue!==null" type="button" :disabled="disabled" :aria-label="'Очистить: '+label" @click="choose(null)">×</button></div>
 <div v-if="opened" class="picker-popup"><p class="picker-hint">Поиск по номеру, названию, кадастровому номеру или дороге</p>
  <p v-if="remoteBusy" class="picker-hint">Поиск…</p><p v-if="remoteError" class="picker-hint" role="alert">{{remoteError}}</p>
  <ul :id="listId" role="listbox" :aria-label="label"><li v-for="(option,i) in options" :id="listId+'-'+i" :key="option.id??'all'" role="option" :aria-selected="option.id===modelValue" :class="{active:i===active}" @pointerdown.prevent="choose(option.id)">{{ option.label }}</li></ul>
  <p v-if="choices.total>choices.rows.length" class="picker-hint" role="status">Показаны первые {{ choices.rows.length }} из {{ choices.total }}. Уточните поиск.</p><p v-else-if="!choices.total && !remoteBusy && !remoteError" class="picker-hint" role="status">Совпадений нет.</p>
 </div>
</div></template>
<style scoped>
.upts-object-picker{position:relative;min-width:0;width:100%}.picker-input{display:flex;align-items:center;gap:3px}.picker-input input{width:100%;min-width:0;height:34px}.picker-input button{flex:none;padding:4px 8px;font-size:18px}.picker-popup{position:absolute;top:100%;left:0;width:100%;min-width:240px;z-index:30;background:var(--work-panel,#fff);color:var(--work-text,#172033);border:1px solid var(--work-line,#cad5e5);border-radius:6px;box-shadow:0 5px 18px #0002}.picker-popup ul{max-height:280px;overflow:auto;list-style:none;margin:0;padding:3px}.picker-popup li{padding:7px 9px;font-size:12px;overflow-wrap:anywhere;cursor:pointer;border-radius:4px}.picker-popup li:hover,.picker-popup li.active{background:color-mix(in srgb,var(--work-accent,#2563eb) 14%,var(--work-panel,#fff))}.picker-hint{margin:0;padding:7px 9px;font-size:11px;color:var(--work-muted,#64748b)}
</style>
