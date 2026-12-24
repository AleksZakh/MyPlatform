<script setup lang="ts">
import type {ReviewLookup,ReviewOption} from '~~/shared/lab-reviewed-documents/create'
import {useReviewFeedback} from './reviewFeedback'
const props=defineProps<{
  label:string;kind:ReviewLookup;modelValue:ReviewOption|null;filters?:Record<string,number|undefined>;
  hints?:boolean;disabled?:boolean;validationError?:string;inherited?:boolean;placeholder?:string
}>()
const emit=defineEmits<{'update:modelValue':[ReviewOption|null]}>()
const open=ref(false),query=ref(''),rows=ref<ReviewOption[]>([]),page=ref(1),hasNext=ref(false),all=ref(false),filtered=ref(false),busy=ref(false),error=ref('')
const {notify,errors}=useReviewFeedback()
errors(()=>error.value)
const canAdd=ref(false),saving=ref(false),searchInput=ref<HTMLInputElement|null>(null)
const manual=computed(()=>props.kind==='layers'||props.kind==='mixtures')
const typed=computed(()=>query.value.trim())
const fresh=computed(()=>manual.value&&typed.value&&!['-','—','–','−'].includes(typed.value)&&!rows.value.some(r=>r.name.toLocaleLowerCase('ru')===typed.value.toLocaleLowerCase('ru')))
const message=(e:any)=>e?.data?.data?.message||e?.data?.message||e?.message||'Не удалось загрузить список.'
const prompt=computed(()=>props.kind==='objects'?'Название объекта или номер договора…':
  props.kind==='contracts'?'Номер или название договора…':manual.value?'Поиск или новое значение…':'Поиск…')
let generation=0,controller:AbortController|undefined,timer:ReturnType<typeof setTimeout>|undefined
function invalidate(){
  ++generation
  clearTimeout(timer)
  controller?.abort()
  controller=undefined
  rows.value=[];hasNext.value=false;busy.value=false;error.value=''
}
function schedule(p=1,delay=0){
  invalidate()
  if(!open.value||props.disabled)return
  const g=generation,search=typed.value
  page.value=p;busy.value=true;canAdd.value=false
  timer=setTimeout(async()=>{
    if(g!==generation)return
    controller=new AbortController()
    try{
      const r=await $fetch<{rows:ReviewOption[];hasNext:boolean;filtered:boolean;canAdd?:boolean}>('/api/lab/reviewed-documents/options',{
        query:{kind:props.kind,search,page:p,all:all.value?'1':'0',...props.filters},retry:0,signal:controller.signal
      })
      if(g!==generation||!open.value||typed.value!==search)return
      rows.value=r.rows;hasNext.value=r.hasNext;filtered.value=r.filtered;canAdd.value=!!r.canAdd
    }catch(e){if(g===generation)error.value=message(e)}
    finally{if(g===generation){busy.value=false;controller=undefined}}
  },delay)
}
watch(query,()=>{if(open.value)schedule(1,210)},{flush:'sync'})
function enter(event:KeyboardEvent){
  if(event.isComposing)return
  query.value=(event.target as HTMLInputElement).value
  schedule()
}
function close(){invalidate();open.value=false}
function toggle(){
  if(open.value){close();return}
  all.value=false;query.value='';open.value=true;canAdd.value=false;schedule()
  void nextTick(()=>searchInput.value?.focus({preventScroll:true}))
}
function choose(value:ReviewOption|null){
  emit('update:modelValue',value)
  notify(props.label.replace(/ *\*$/,''),value?.name||(props.kind==='suppliers'?'Используется подрядчик':'Значение очищено'),'info')
  close()
}
async function createLayer(){
  if(saving.value||!fresh.value||!canAdd.value||props.kind!=='layers')return
  saving.value=true;error.value=''
  const g=generation
  try{
    const r=await $fetch<{row:ReviewOption}>('/api/lab/reviewed-documents/dictionaries',{
      method:'POST',headers:{'x-space-rrd':'1'},body:{kind:'layers',name:typed.value,isActive:true},retry:0
    })
    if(g===generation){emit('update:modelValue',r.row);close()}
    notify('Конструктив добавлен в справочник',r.row.name)
  }catch(e){if(g===generation)error.value=message(e)}
  finally{saving.value=false}
}
watch(()=>JSON.stringify(props.filters||{}),()=>{if(open.value)close()})
watch(()=>props.disabled,v=>{if(v)close()})
onBeforeUnmount(invalidate)
</script>
<template>
  <div class="rrd-lookup">
    <span class="rrd-label">{{label}} <small v-if="inherited" class="rrd-muted"> · совпадает с подрядчиком</small></span>
    <div class="rrd-lookup-bar">
      <button class="rrd-choice" type="button" :aria-label="label" :title="modelValue?.name" :class="{'rrd-object-choice':kind==='objects'}"
        :disabled="disabled||saving" :aria-expanded="open" :aria-invalid="!!validationError" @click="toggle">
        <span>{{modelValue?.name||placeholder||'Выберите значение'}}</span><Icon name="lucide:chevron-down" size="16"/>
      </button>
      <UButton v-if="modelValue&&!inherited" :disabled="disabled||saving" icon="lucide:x" color="neutral" variant="outline" size="sm" aria-label="Очистить значение" @click="choose(null)"/>
    </div>
    <p v-if="validationError" class="rrd-lookup-error">{{validationError}}</p>
    <div v-if="open" class="rrd-options" @keydown.esc.stop.prevent="close">
      <div class="rrd-lookup-bar">
        <input ref="searchInput" v-model="query" :maxlength="manual?2000:500" :disabled="saving" :placeholder="prompt" :aria-label="'Поиск по полю «'+label+'»'" @keydown.enter.stop.prevent="enter"/>
        <UButton type="button" size="sm" icon="lucide:search" :disabled="saving" @click="schedule()">Найти</UButton>
      </div>
      <label v-if="hints" class="rrd-check"><input v-model="all" type="checkbox" @change="schedule()"/> Показать все</label>
      <p v-if="hints&&!busy&&!error" class="rrd-muted">{{filtered?'Подбор по истории реестра и настройкам объекта.':'Поиск по общему справочнику.'}}</p>
      <p v-if="busy" role="status">Загрузка…</p>
      <template v-else>
        <p v-if="error" role="alert" class="text-red-600">{{error}}</p>
        <div v-if="fresh" class="rrd-new">
          <button type="button" :disabled="saving" @click="choose({id:0,name:typed})">Использовать «{{typed}}» в записи</button>
          <button v-if="!error&&canAdd&&kind==='layers'&&typed.length<=1000" type="button" :disabled="saving" @click="createLayer">Создать в справочнике «{{typed}}»</button>
        </div>
        <div class="rrd-option-list">
          <button v-for="r in rows" :key="r.id||r.name" type="button" :disabled="saving" @click="choose(r)">
            {{r.name}} <small v-if="r.hint" class="rrd-muted"> · {{r.hint}}</small>
            <small v-if="r.group" class="rrd-muted block">{{r.group}}</small>
          </button>
          <p v-if="!error&&!rows.length&&!fresh" class="rrd-muted">{{manual&&!typed?'Введите новое значение.':'Нет подходящих позиций.'}}</p>
        </div>
      </template>
      <div class="rrd-lookup-bar">
        <UButton size="xs" color="neutral" variant="outline" :disabled="busy||saving||page<=1" @click="schedule(page-1)">Назад</UButton>
        <span class="rrd-muted">{{page}}</span>
        <UButton size="xs" color="neutral" variant="outline" :disabled="busy||saving||!hasNext" @click="schedule(page+1)">Вперёд</UButton>
        <UButton size="xs" color="neutral" variant="ghost" :disabled="saving" @click="close">Закрыть</UButton>
      </div>
    </div>
  </div>
</template>
<style scoped>
.rrd-lookup{min-width:0;display:flex;flex-direction:column;gap:3px}.rrd-label{font-size:12px;font-weight:500}.rrd-lookup-bar{display:flex;gap:5px;align-items:center}.rrd-choice,.rrd-options input:not([type=checkbox]){flex:1;min-width:0;width:100%;border:1px solid var(--space-erg-line,var(--ui-border));border-radius:5px;background:var(--space-erg-panel,var(--ui-bg));padding:7px 9px;color:inherit;font:inherit}.rrd-choice{display:flex;justify-content:space-between;align-items:center;text-align:left;gap:5px;font-size:13px;min-height:34px}.rrd-choice>span:first-child{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rrd-choice>:last-child{flex-shrink:0}
.rrd-object-choice{box-sizing:border-box;height:36px}.rrd-options{border:1px solid var(--space-erg-line,var(--ui-border));background:var(--space-erg-raised,var(--ui-bg-elevated));padding:7px;border-radius:5px;display:flex;flex-direction:column;gap:5px}.rrd-option-list{max-height:180px;overflow:auto}.rrd-option-list button{width:100%;text-align:left;padding:6px;border-bottom:1px solid var(--space-erg-line,var(--ui-border));font-size:12px}.rrd-option-list button:hover{background:var(--ui-bg-accented)}.rrd-check,.rrd-muted{font-size:12px;color:var(--space-erg-muted,var(--ui-text-muted))}
.rrd-choice[aria-invalid="true"]{border-color:var(--ui-error,#dc2626);box-shadow:0 0 0 1px var(--ui-error,#dc2626)}.rrd-lookup-error{font-size:12px;color:var(--ui-error,#dc2626);font-weight:500}
.rrd-new{display:grid;gap:3px}
.rrd-new button{padding:6px 8px;text-align:left;border-radius:6px;background:var(--ui-bg-accented);font-size:13px;color:var(--ui-primary);cursor:pointer}
.rrd-new button,.rrd-option-list button{overflow-wrap:anywhere;white-space:normal}
.rrd-options input:not([type=checkbox]){font-size:13px}
</style>
