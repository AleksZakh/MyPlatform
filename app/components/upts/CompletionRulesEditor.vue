<script setup lang="ts">
import {computed,onMounted,ref} from 'vue';
import type {CompletionPolicy,CompletionRequirement} from '~~/shared/types/upts-completion';
import type {WorkUser} from '~~/shared/types/work';
import {workUserName} from '~~/shared/types/work';
import {UPTS_DOCUMENT_TYPES,workResultInstructions} from '~~/shared/utils/upts-work-results';
const props=defineProps<{modelValue:CompletionPolicy}>();
const emit=defineEmits<{ 'update:modelValue':[CompletionPolicy] }>();
const people=ref<WorkUser[]>([]),error=ref('');
const policy=computed(()=>props.modelValue);
function update(patch:Partial<CompletionPolicy>){emit('update:modelValue',{...policy.value,...patch});}
function change(index:number,patch:Partial<CompletionRequirement>){update({requirements:policy.value.requirements.map((r,i)=>i===index?{...r,...patch}:r)});}
function kind(r:CompletionRequirement){return r.field&&r.documents?'LEGACY':r.documents?'DOCUMENT':r.field==='kuvdEntries'?'KUVD':'TEXT';}
function setKind(i:number,value:string){const r=policy.value.requirements[i]!;update({requirements:policy.value.requirements.map((old,n)=>n!==i?old:{key:r.key,label:r.label,...(value==='DOCUMENT'?{documents:[],documentDate:false}:value==='KUVD'?{field:'kuvdEntries' as const}:{field:'textValues' as const})})});}
function add(){update({requirements:[...policy.value.requirements,{key:crypto.randomUUID(),label:'Дополнительный результат',field:'textValues'}]});}
function target(value:string){
 const defaultReviewer=people.value.filter(p=>/^гацаева алена(?: |$)/.test(workUserName(p).toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/\s+/g,' ').trim()));
 const selected=policy.value.reviewerId|| (defaultReviewer.length===1?defaultReviewer[0]!.id:null);
 update({targetStatus:value as 'DONE'|'REVIEW',reviewerId:value==='REVIEW'?selected:null,reviewerName:value==='REVIEW'?workUserName(people.value.find(p=>p.id===selected)):undefined});
}
function reviewer(value:string){const person=people.value.find(p=>p.id===Number(value));update({reviewerId:person?.id||null,reviewerName:person?workUserName(person):undefined});}
onMounted(async()=>{try{people.value=await $fetch<WorkUser[]>('/api/upts/people');}catch{error.value='Не удалось загрузить проверяющих. Закройте и снова откройте редактор.';}});
</script>
<template><section class="completion-rules">
 <h3>Условия завершения</h3>
 <label v-if="policy.requirements.length>1">Сочетание условий<select :value="policy.mode" @change="update({mode:($event.target as HTMLSelectElement).value as 'ALL'|'ANY'})"><option value="ALL">И — выполнить все условия</option><option value="ANY">ИЛИ — выполнить хотя бы одно условие</option></select></label>
 <div v-for="(r,i) in policy.requirements" :key="r.key" class="completion-condition">
  <label>Результат<input :value="r.label" maxlength="250" required @input="change(i,{label:($event.target as HTMLInputElement).value})" /></label>
  <label>Условие<select :value="kind(r)" @change="setKind(i,($event.target as HTMLSelectElement).value)"><option value="TEXT">Текстовое поле</option><option value="DOCUMENT">Документ</option><option value="KUVD">Номер и дата КУВД</option><option v-if="kind(r)==='LEGACY'" value="LEGACY">Текст + документ</option></select></label>
  <label v-if="r.field && r.documents">Сочетание текста и документа<select :value="r.combination||'ANY'" @change="change(i,{combination:($event.target as HTMLSelectElement).value as 'ALL'|'ANY',label:r.label.replace(/: текст (?:или|и) документ$/,': текст '+(($event.target as HTMLSelectElement).value==='ALL'?'и':'или')+' документ')})"><option value="ALL">И — нужны текст и документ</option><option value="ANY">ИЛИ — достаточно текста или документа</option></select></label>
  <label v-if="r.documents">Тип документа<select :value="r.documents.join('|')" @change="change(i,{documents:($event.target as HTMLSelectElement).value?($event.target as HTMLSelectElement).value.split('|'):[]})"><option value="">Любой</option><option v-if="r.documents.length>1" :value="r.documents.join('|')">{{r.documents.join(' или ')}}</option><option v-for="t in UPTS_DOCUMENT_TYPES" :key="t" :value="t">{{t}}</option></select></label>
  <label v-if="r.documents" class="completion-check"><input type="checkbox" :checked="r.documentDate" @change="change(i,{documentDate:($event.target as HTMLInputElement).checked})"/>Обязательна дата документа</label>
  <button type="button" :disabled="policy.requirements.length===1" :aria-label="'Удалить условие '+r.label" @click="update({requirements:policy.requirements.filter((_,n)=>n!==i)})"><Icon name="lucide:trash-2"/></button>
 </div>
 <button type="button" :disabled="policy.requirements.length>=20" @click="add">+ Условие</button>
 <label>После выполнения условий<select :value="policy.targetStatus" @change="target(($event.target as HTMLSelectElement).value)"><option value="DONE">Выполнена</option><option value="REVIEW">На проверке</option></select></label>
 <label v-if="policy.targetStatus==='REVIEW'">Проверяющий<select :value="policy.reviewerId||''" required @change="reviewer(($event.target as HTMLSelectElement).value)"><option value="">Выберите сотрудника</option><option v-for="p in people" :key="p.id" :value="p.id">{{workUserName(p)}}</option></select></label>
 <p v-if="error" role="alert">{{error}}</p>
 <p class="work-muted">{{workResultInstructions({completionPolicy:policy})}}</p>
 <p class="work-muted">Настройки применятся к новым работам и запланированным работам, к которым ещё не приступали. Уже начатые работы сохранят прежние условия. При передаче на проверку следующая работа начнётся после принятия результата.</p>
</section></template>
<style scoped>.completion-rules{display:grid;gap:10px}.completion-rules h3{margin:0;font-size:14px}.completion-condition{border:1px solid var(--work-line);border-radius:6px;padding:10px;display:grid;grid-template-columns:1fr 1fr;gap:8px}.completion-check{display:flex;flex-direction:row;align-items:center;gap:6px}.completion-condition>button{justify-self:end;grid-column:2}.completion-rules>button{justify-self:start}.completion-rules .work-muted{font-size:12px;margin:0}@media(max-width:500px){.completion-condition{grid-template-columns:1fr}.completion-condition>button{grid-column:1}}</style>
