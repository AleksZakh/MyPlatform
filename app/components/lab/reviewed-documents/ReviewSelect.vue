<script setup lang="ts" generic="T extends string|number|null">
import {computed} from 'vue'
import {useReviewFeedback} from './reviewFeedback'
const props=defineProps<{modelValue:T;items:readonly {value:T;label:string;disabled?:boolean;search?:string}[];label:string;disabled?:boolean}>()
const emit=defineEmits<{'update:modelValue':[value:T];change:[value:T]}>()
const {notify}=useReviewFeedback()
const options=computed(()=>props.items.map((x,i)=>({label:x.label,search:x.search||'',disabled:!!x.disabled,value:String(i)})))
const selected=computed(()=>{
  const i=props.items.findIndex(x=>x.value===props.modelValue)
  return i<0?undefined:String(i)
})
function choose(token:string|undefined){
  if(token==null)return
  const item=props.items[Number(token)]
  if(!item||item.disabled||item.value===props.modelValue)return
  emit('update:modelValue',item.value)
  emit('change',item.value)
  notify(props.label,item.label,'info')
}
</script>
<template>
  <USelectMenu class="rrd-select min-w-0" :model-value="selected" :items="options" value-key="value"
    :disabled="disabled" :aria-label="label" :placeholder="label" :filter-fields="['label','search']"
    :ui="{content:'z-[140] min-w-[10rem] max-w-[min(92vw,42rem)]',base:'min-w-0',value:'truncate',trailingIcon:'size-4'}"
    :search-input="{placeholder:'Поиск…'}"
    @update:model-value="choose">
    <template #empty>Нет подходящих значений</template>
    <template #item-label="{item}"><span class="whitespace-normal break-words">{{item.label}}</span></template>
  </USelectMenu>
</template>
<style scoped>
.rrd-select{max-width:100%;font-size:13px;line-height:1.25;cursor:pointer}
.rrd-select:disabled{cursor:default}
</style>
