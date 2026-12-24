<script setup lang="ts">
import {useReviewFeedback} from './reviewFeedback'
const {errors}=useReviewFeedback()
import type {RegistryChoiceField,RegistryFilterOption as Option} from '~~/shared/lab-reviewed-documents/registry'
const props=defineProps<{field:RegistryChoiceField;label:string;icon:string;selected:Option[];scope:string}>()
const emit=defineEmits<{select:[items:Option[]]}>()
const open=ref(false),search=ref(''),busy=ref(false),error=ref(''),more=ref(false)
const rows=ref<Option[]>([]),page=ref(1),source=ref<'reference'|'text'>('reference')
const sources={basis:['Договоры','Гарантийные письма'],layer:['Справочник','Ручной ввод'],reviewers:['Сотрудники','Без учётной записи']}
const dual=computed(()=>sources[props.field as keyof typeof sources])
const multi=computed(()=>props.field==='materials')
const items=computed(()=>search.value.trim() && !multi.value && !busy.value
  ? [...rows.value,{value:'contains',label:'Содержит «'+search.value.trim()+'»'}] : rows.value)
let controller:AbortController|undefined,timer:ReturnType<typeof setTimeout>|undefined
function cancel(){clearTimeout(timer);controller?.abort();controller=undefined;busy.value=false}
async function load(p=1){
  cancel()
  const request=new AbortController()
  controller=request;busy.value=true;error.value=''
  try{
    const result=await $fetch<{rows:Option[];hasNext:boolean}>('/api/lab/reviewed-documents/filter-options',{
      query:{field:props.field,source:source.value,search:search.value.trim(),page:p,scope:props.scope},
      signal:request.signal,retry:0
    })
    if(controller!==request)return
    rows.value=p===1?result.rows:[...rows.value,...result.rows]
    page.value=p;more.value=result.hasNext
  }catch{if(controller===request)error.value='Не удалось загрузить значения.'}
  finally{if(controller===request)busy.value=false}
}
watch([open,search,source,()=>props.scope],()=>{
  cancel();more.value=false;rows.value=[];error.value=''
  if(!open.value)return
  busy.value=true;timer=setTimeout(()=>void load(),search.value?240:0)
})
onBeforeUnmount(cancel)
function choose(values:unknown){
  if(!values){emit('select',[]);return}
  const next=(Array.isArray(values)?values:[values]) as Option[]
  if(next.length>100){error.value='Можно выбрать до 100 материалов.';return}
  emit('select',next.map(x=>x.value==='contains'?{label:search.value.trim(),value:''}:x))
}

errors(()=>error.value)
</script>
<template>
  <div class="min-w-0">
    <div class="font-semibold flex items-center gap-2 text-gray-700 dark:text-gray-200 text-sm mb-1">
      <span class="lab-filter-pictogram shrink-0"><Icon :name="icon" size="23"/></span>{{label}}
    </div>
    <div class="flex items-center gap-1">
      <USelectMenu v-model:open="open" v-model:search-term="search" :aria-label="label" :multiple="multi"
        :model-value="multi?selected:selected[0]" by="value" :items="items" :loading="busy" ignore-filter
        :ui="{base:'lab-filter-select',content:'lab-filter-menu z-[110]'}" class="w-full min-w-0 shadow-sm"
        :search-input="{placeholder:'Поиск в списке...',maxlength:200}" @update:model-value="choose">
        <span class="truncate">{{multi&&selected.length?'Выбрано материалов: '+selected.length:selected[0]?.label||'Выберите значение'}}</span>
        <template #item-label="{item}">
          <span class="flex flex-col whitespace-normal break-words">{{item.label}}
            <small v-if="'group' in item && item.group" class="text-muted">{{item.group}}</small>
          </span>
        </template>
        <template #content-top>
          <div v-if="dual" class="flex gap-2 p-1">
            <UButton v-for="(title,i) in dual" :key="title" size="xs" :variant="(i===0)===(source==='reference')?'solid':'outline'"
              @mousedown.prevent @click.stop="source=i===0?'reference':'text'">{{title}}</UButton>
          </div>
        </template>
        <template #empty>{{busy?'Загрузка…':'Нет подходящих значений'}}</template>
        <template #content-bottom>
          <div v-if="error||more" class="p-2">
            <span v-if="error" class="text-red-600 text-xs">{{error}}</span>
            <UButton size="xs" variant="outline" :loading="busy" @mousedown.prevent @click.stop="load(error?1:page+1)">{{error?'Повторить':'Показать ещё'}}</UButton>
          </div>
        </template>
      </USelectMenu>
      <button v-if="selected.length" type="button" class="filter-clear" :aria-label="'Очистить: '+label" title="Очистить" @click="emit('select',[])">×</button>
    </div>
    <ul v-if="multi&&selected.length" class="selected-materials-viewport" aria-label="Выбранные материалы">
      <li v-for="m in selected" :key="m.value" class="flex items-center justify-between gap-2 text-xs">
        {{m.label}}<button type="button" class="filter-clear" :aria-label="'Убрать материал '+m.label" @click="emit('select',selected.filter(x=>x.value!==m.value))">×</button>
      </li>
    </ul>
  </div>
</template>
<style scoped>
.filter-clear{flex:none;cursor:pointer;color:var(--ui-text-muted);font-size:19px;line-height:1;width:22px}
.selected-materials-viewport{max-height:100px;overflow:auto;margin-top:6px}
</style>
