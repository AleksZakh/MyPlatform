<script setup lang="ts">
import {useReviewFeedback} from './reviewFeedback'
const {notify,errors}=useReviewFeedback()
import ReviewSelect from './ReviewSelect.vue'
import {DialogTitle,DialogDescription} from 'reka-ui'
import ReviewFacet from './ReviewFacet.vue'
import {registryColumns,registryFilterQuery,emptyRegistryFilters,type RegistryFilters,type RegistryChoices,type RegistryChoiceField as Field,type RegistryFilterOption as Option} from '~~/shared/lab-reviewed-documents/registry'
import {REVIEWED_DOCUMENT_STATUSES} from '~~/shared/lab-reviewed-documents/catalog'
import {cleanDraft,type FilterTemplate} from '~~/shared/lab-reviewed-documents/filter-template'
const props=defineProps<{initial:RegistryFilters;choices:RegistryChoices;full:boolean;materials:string[]}>()
const emit=defineEmits<{close:[];apply:[filters:RegistryFilters,choices:RegistryChoices,materials:string[]]}>()
const filters=ref({...props.initial}),choices=ref({...props.choices}),materials=ref([...props.materials])
const labels=Object.fromEntries(registryColumns.map(c=>[c.key,c.label])) as Record<Field,string>
const icons:Record<Field,string>={
  basis:'streamline-freehand-color:content-paper-edit',object:'streamline-freehand-color:tags-double',
  incomingNumber:'streamline-flex-color:number-sign-flat',reviewers:'streamline-freehand-color:job-profile-search',
  contractor:'streamline-freehand-color:business-product-supplier-1',supplier:'streamline-freehand-color:office-business-card',
  code:'streamline-freehand-color:office-stamp-document',composition:'streamline-flex-color:number-sign-flat',
  layer:'streamline-ultimate-color:road-straight',mixture:'streamline-freehand-color:module-building-blocks',
  materials:'streamline-freehand-color:module-building-blocks',manufacturers:'streamline-cyber-color:factory'
}
const groups:{title:string;icon:string;fields:Field[]}[]=[
  {title:'Объект и участники',icon:icons.contractor,fields:['object','basis','contractor','supplier']},
  {title:'Документация',icon:'streamline-freehand-color:task-list-pen',fields:['incomingNumber','code','reviewers']},
  {title:'Смесь и материалы',icon:icons.mixture,fields:['composition','layer','mixture',...(props.full?['materials','manufacturers'] as const:[])]}
]
function selected(k:Field):Option[]{
  if(k==='materials'&&filters.value.materialIds)return filters.value.materialIds.split(',').map((x,i)=>({value:'id:'+x,label:materials.value[i]||x}))
  return filters.value[k]?[{label:filters.value[k],value:choices.value[k]||''}]:[]
}
function select(k:Field,items:Option[]){
  notify(labels[k],items.length>1?'Выбрано '+items.length:items[0]?.label||'Значение очищено','info')
  delete choices.value[k];filters.value[k]=''
  if(k==='materials'){
    materials.value=items.map(x=>x.label)
    filters.value.materialIds=items.map(x=>x.value.slice(3)).join(',')
  }else if(items[0]){
    filters.value[k]=items[0].label
    if(items[0].value)choices.value[k]=items[0].value
  }
}
const query=computed(()=>registryFilterQuery(filters.value,choices.value,props.full))
function scope(k:Field){
  const q={...query.value};delete q[`${k}Choice`];q[k]=''
  if(k==='materials')delete q.materialIds
  return JSON.stringify(Object.fromEntries(Object.entries(q).filter(([,v])=>v)))
}
const count=ref<number|null>(null),pending=ref(false),warning=ref(''),problem=ref('')
const dateError=computed(()=>filters.value.dateFrom&&filters.value.dateTo&&filters.value.dateFrom>filters.value.dateTo?'Начальная дата позже конечной.':'')
let timer:ReturnType<typeof setTimeout>|undefined,controller:AbortController|undefined
function cancel(){clearTimeout(timer);controller?.abort();controller=undefined}
async function preview(){
  cancel()
  const c=new AbortController();controller=c;pending.value=true;warning.value=''
  try{
    const result=await $fetch<{total:number}>('/api/lab/reviewed-documents/records',{query:{...query.value,preview:'1'},signal:c.signal,retry:0})
    if(controller===c)count.value=result.total
  }catch{if(controller===c)warning.value='Не удалось проверить количество записей.'}
  finally{if(controller===c)pending.value=false}
}
watch(query,()=>{
  cancel();count.value=null;warning.value='';pending.value=!dateError.value
  if(pending.value)timer=setTimeout(()=>void preview(),260)
},{immediate:true})
onBeforeUnmount(cancel)
const templates=ref<FilterTemplate[]>([]),onlyMine=ref(true),selectedId=ref<number>(),name=ref(''),shared=ref(false),isDefault=ref(false),saving=ref(false),popover=ref(false)
const options=computed(()=>templates.value.map(t=>({value:t.id,label:t.name+(t.isDefault?' · по умолчанию':!t.mine?' · общий':'')})))
const url='/api/lab/reviewed-documents/templates'
let version=0
async function reload(){
  const g=++version
  try{
    const data=await $fetch<FilterTemplate[]>(url,{query:{onlyMine:onlyMine.value?'1':'0'},retry:0})
    if(g===version)templates.value=data
  }catch{if(g===version)problem.value='Не удалось загрузить шаблоны. Условия можно выбрать вручную.'}
}
watch(onlyMine,()=>{selectedId.value=undefined;void reload()})
onMounted(reload)
function change(t?:FilterTemplate){
  notify(t?'Шаблон выбран':'Условия сброшены',t?.name,'info')
  const search=filters.value.search
  selectedId.value=t?.id;name.value=t?.mine?t.name:'';shared.value=!!t?.mine&&t.shared;isDefault.value=!!t?.isDefault
  filters.value={...(t?.filters||emptyRegistryFilters()),search}
  choices.value={...t?.choices};materials.value=[...(t?.materials||[])];problem.value=''
}
async function save(){
  if(!name.value.trim()||dateError.value||saving.value)return
  saving.value=true;problem.value=''
  try{
    const current=templates.value.find(t=>t.mine&&t.id===selectedId.value&&t.name===name.value.trim())
    const draft=cleanDraft({filters:filters.value,choices:choices.value,materials:materials.value},props.full)
    const saved=await $fetch<{id:number}>(url,{method:'POST',headers:{'x-space-rrd':'1'},retry:0,
      body:{...draft,id:current?.id,name:name.value.trim(),shared:shared.value,isDefault:isDefault.value}})
    await reload();selectedId.value=saved.id;popover.value=false;notify('Шаблон фильтра сохранён',name.value)
  }catch(e:any){problem.value=e?.data?.message||'Не удалось сохранить шаблон.'}
  finally{saving.value=false}
}
function applyFilters(){if(!dateError.value)emit('apply',{...filters.value},{...choices.value},[...materials.value])}

errors(()=>problem.value,()=>warning.value)
</script>
<template>
  <UModal :open="true"
    title="Настройка фильтра"
    description="Выбор условий для реестра рассмотренной документации"
    @update:open="value => { if (!value) emit('close') }"
    :ui="{
      header: 'lab-filter-header', body: 'lab-filter-body min-h-0 w-full overflow-auto', footer: 'lab-filter-footer',
      content: 'space-lab-dialog space-lab-filter lab-filter-modal sm:max-w-4xl md:max-w-5xl lg:max-w-6xl xl:max-w-[1536px] max-h-[94dvh] flex flex-col w-full bg-gray-100'
    }"
  >

    <template #header>
      <div class="flex items-center justify-between w-full">
        <div class="flex items-center gap-3">
          <div class="text-2xl text-blue-500">
            <span class="lab-filter-pictogram" aria-hidden="true"><Icon name="streamline-freehand-color:book-bookmark" size="28" /></span>
          </div>
          <div>
            <DialogTitle class="text-lg font-semibold text-gray-900 dark:text-white">
              Настройка фильтра
            </DialogTitle>
            <DialogDescription class="text-sm text-gray-500 dark:text-gray-400">
              настройка значений
            </DialogDescription>
          </div>
        </div>
        <UButton
            variant="ghost"
            color="neutral"
            icon="i-heroicons-x-mark-20-solid"
            aria-label="Закрыть фильтр"
            class="lab-filter-close rounded-full hover:bg-gray-100 transition-colors"
            @click="emit('close')"
        />
      </div>
    </template>


    <template #body>
      <div class="panel-wrapper shadow-md">
        <form
          @submit.prevent="applyFilters"
          class="lab-filter-form bg-white rounded-md gap-4 px-5 md:px-6 pt-6 md:pt-6 pb-6 md:pb-7 relative"
        >
          <div class="filter-status mb-4 text-sm" aria-live="polite">
            <span v-if="dateError" class="text-red-600">{{dateError}}</span>
            <span v-else-if="pending">Уточняем списки…</span>
            <span v-else-if="warning">{{warning}} <button type="button" class="underline" @click="preview">Повторить</button></span>
            <span v-else-if="count===0">По выбранным условиям записей нет. Уберите или измените одно из условий.</span>
            <span v-else-if="count!==null">Подходящих записей: {{count}}</span>
            <p v-if="problem" class="text-red-600" role="alert">{{problem}}</p>
          </div>
          <div class="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <fieldset v-for="(g,i) in groups" :key="g.title" class="lab-filter-section border-2 border-gray-200 min-w-0 p-3 rounded-md bg-white/80">
              <legend class="text-xl font-normal px-2 flex items-center gap-2 bg-transparent">
                <span class="lab-filter-pictogram"><Icon :name="g.icon" size="24"/></span>{{g.title}}
              </legend>
              <div class="flex flex-col gap-3">
                <div v-if="i===1">
                  <div class="rrd-label"><span class="lab-filter-pictogram"><Icon name="streamline-freehand-color:calendar-grid" size="24"/></span>Дата Входящего письма / задачи ОТД</div>
                  <div class="flex items-center gap-2">
                    <input v-model="filters.dateFrom" type="date" aria-label="Дата Входящего письма с"/>
                    <span class="text-gray-400">—</span>
                    <input v-model="filters.dateTo" type="date" aria-label="Дата Входящего письма по"/>
                  </div>
                </div>
                <ReviewFacet v-for="k in g.fields" :key="k" :field="k" :label="k==='materials'?'Материалы':labels[k]"
                  :icon="icons[k]" :scope="scope(k)" :selected="selected(k)" @select="select(k,$event)"/>
                <label v-if="i===0">
                  <span class="rrd-label"><span class="lab-filter-pictogram"><Icon name="streamline-freehand-color:content-paper-edit" size="24"/></span>Примечание</span>
                  <input v-model="filters.note" maxlength="200" placeholder="Поиск в примечании…"/>
                </label>
                <label v-if="i===1">
                  <span class="rrd-label"><span class="lab-filter-pictogram"><Icon name="streamline-freehand-color:form-edition-clipboard-check" size="24"/></span>Результат рассмотрения</span>
                  <ReviewSelect v-model="filters.status" class="w-full" label="Результат рассмотрения"
                    :items="[{value:'',label:'Все результаты'},...REVIEWED_DOCUMENT_STATUSES.map(s=>({value:s.key,label:s.label}))]"/>
                </label>
              </div>
            </fieldset>
          </div>
        </form>
      </div>
    </template>
    <template #footer>
      <div class="flex w-full flex-wrap gap-3 items-center justify-between">
        <div class="flex flex-wrap gap-2 items-center">
          <UIcon name="streamline-freehand-color:book-bookmark" class="lab-filter-symbol size-6 text-blue-600"/> Выбрать шаблон
          <USelectMenu :model-value="selectedId" :items="options" value-key="value" placeholder="Шаблон фильтра" aria-label="Шаблон фильтра"
            class="shadow-sm w-50" :search-input="{placeholder:'Введите шаблон...'}" :ui="{base:'lab-filter-select',content:'lab-filter-menu'}"
            @update:model-value="value=>change(templates.find(t=>t.id===value))"/>
          <UCheckbox v-model="onlyMine" color="info" label="только мои"/>
        </div>
        <div class="flex flex-wrap gap-3">
          <UButton color="neutral" variant="outline" class="lab-filter-action px-5" @click="change()"><Icon class="lab-filter-symbol" name="system-uicons:reset" size="24"/>Сбросить всё</UButton>
          <UPopover v-model:open="popover" :ui="{content:'space-lab-template-popover lab-filter-save-popover'}" :content="{side:'top'}">
            <UButton color="neutral" variant="subtle" class="lab-filter-action px-4" aria-label="Сохранить шаблон фильтра" title="Сохранить шаблон фильтра">
              <span class="lab-filter-pictogram"><Icon name="streamline-freehand-color:floppy-disk" size="24"/></span>
            </UButton>
            <template #content>
              <form class="p-4 grid gap-3 max-w-80" @submit.prevent="save">
                <strong>Сохранить в качестве шаблона?</strong>
                <label>Укажите имя шаблона<input v-model="name" required maxlength="120" class="border rounded-md p-2 w-full"/></label>
                <UCheckbox v-model="isDefault" label="Использовать по умолчанию"/>
                <UCheckbox v-model="shared" label="Открыть другим пользователям с тем же уровнем просмотра РРД"/>
                <p v-if="problem" role="alert" class="text-sm text-red-600">{{problem}}</p>
                <UButton type="submit" :loading="saving" :disabled="!!dateError||!name.trim()">Сохранить</UButton>
              </form>
            </template>
          </UPopover>
          <UButton color="secondary" variant="outline" class="lab-filter-action lab-filter-apply font-semibold py-2 px-7" :disabled="!!dateError" @click="applyFilters">
            <span class="lab-filter-pictogram"><Icon name="streamline-freehand-color:form-edition-clipboard-check" size="24"/></span>Применить фильтр
          </UButton>
        </div>
      </div>
    </template>
  </UModal>
</template>
<style scoped>
.rrd-label{display:flex;align-items:center;gap:8px;font-weight:600;font-size:14px;margin-bottom:4px}
.lab-filter-form input,.lab-filter-form select{width:100%;min-width:0;flex:1;border:1px solid var(--ui-border);background:var(--ui-bg);padding:6px 8px;border-radius:6px;font-size:14px}
.panel-wrapper{width:100%;min-width:0}
.lab-filter-pictogram{display:inline-flex;flex:none}
</style>
