<script setup lang="ts">
import {computed} from 'vue';
import {pageWindow} from '~~/shared/utils/upts-pagination';
const props=defineProps<{total:number;modelValue:number;pageSize:number;compact?:boolean}>();
const emit=defineEmits<{'update:modelValue':[value:number];'update:pageSize':[value:number]}>();
const window=computed(()=>pageWindow(props.total,props.modelValue,props.pageSize));
function go(value:number){emit('update:modelValue',pageWindow(props.total,value,props.pageSize).page);}
</script>
<template><nav class="upts-object-pagination" :class="{'is-compact':compact}" aria-label="Страницы объектов">
 <span role="status">{{ total?window.start+1:0 }}–{{ window.end }} из {{ total }}</span>
 <label>{{compact?'По':'На странице'}} <select :value="pageSize" aria-label="Объектов на странице" @change="emit('update:pageSize',Number(($event.target as HTMLSelectElement).value))"><option :value="15">15</option><option :value="24">24</option><option :value="48">48</option><option :value="96">96</option></select></label>
 <div><button type="button" :disabled="window.page===1" @click="go(1)" aria-label="Первая страница">«</button><button type="button" :disabled="window.page===1" @click="go(window.page-1)">Назад</button><label>{{compact?'Стр.':'Страница'}} <input type="number" min="1" :max="window.pages" :value="window.page" aria-label="Номер страницы объектов" @change="go(Number(($event.target as HTMLInputElement).value))" /> / {{ window.pages }}</label><button type="button" :disabled="window.page===window.pages" @click="go(window.page+1)">Далее</button><button type="button" :disabled="window.page===window.pages" @click="go(window.pages)" aria-label="Последняя страница">»</button></div>
</nav></template>
<style scoped>
.upts-object-pagination{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px 16px;padding:10px 0;font-size:12px}.upts-object-pagination>div{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.upts-object-pagination label{display:inline-flex;align-items:center;gap:5px}.upts-object-pagination input{width:72px;min-width:0}.upts-object-pagination :is(input,select,button){height:30px;padding:4px 7px;font-size:12px}.upts-object-pagination button:disabled{opacity:.45}
.upts-object-pagination.is-compact{padding:0;gap:8px 12px;flex-wrap:nowrap;justify-content:flex-end;min-width:0;white-space:nowrap}
.upts-object-pagination.is-compact>div{flex-wrap:nowrap;gap:4px}
.upts-object-pagination.is-compact label{display:inline-flex;flex-direction:row;align-items:center;gap:4px;margin:0;white-space:nowrap}
.upts-object-pagination.is-compact :is(input,select,button){box-sizing:border-box;height:28px;min-height:28px;padding:3px 6px;font-size:11px}
.upts-object-pagination.is-compact input{width:52px}
@media(max-width:650px){.upts-object-pagination.is-compact{flex-wrap:wrap;justify-content:space-between}.upts-object-pagination.is-compact>div{flex-wrap:wrap}}
</style>
