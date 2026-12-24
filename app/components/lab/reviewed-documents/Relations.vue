<script setup lang="ts">
import {useReviewFeedback} from './reviewFeedback'
const {errors,notices}=useReviewFeedback()
import { computed, onMounted, onBeforeUnmount, ref } from 'vue';
import { relationKinds, relationLabels, type RelationKind, type RelationOption } from '~~/shared/lab-reviewed-documents/relations';
const props=defineProps<{canUpdate:boolean}>();
const endpoint='/api/lab/reviewed-documents/relations';
const kind=ref<RelationKind>('typeMaterial');
const labels=computed(()=>relationLabels[kind.value]);
const left=ref<RelationOption|null>(null),right=ref<RelationOption|null>(null);
const makePanel=()=>({search:'',applied:'',rows:[] as RelationOption[],page:1,total:0,loading:false,error:''});
const panels=ref({left:makePanel(),right:makePanel(),linked:makePanel()});
type Side=keyof typeof panels.value;
const pageSize=25;
const generations:Record<Side,number>={left:0,right:0,linked:0};
const saving=ref(false),notice=ref(''),error=ref('');
const message=(e:unknown)=>{const x=e as {data?:{message?:string;data?:{message?:string}};message?:string};return x?.data?.data?.message||x?.data?.message||x?.message||'Операция не выполнена.';};
function clear(side:Side){generations[side]++;panels.value[side]=makePanel();}
async function load(side:Side){
  const panel=panels.value[side];
  if(side==='linked'&&!left.value)return;
  const generation=++generations[side];panel.loading=true;panel.error='';panel.rows=[];
  try{
    const result=await $fetch<{rows:RelationOption[];total:number}>(endpoint,{query:{kind:kind.value,side,search:panel.applied,page:panel.page,pageSize,...(side==='linked'?{leftId:left.value!.id}:{})},retry:0});
    if(generation!==generations[side])return;
    panel.total=result.total;
    const max=Math.max(1,Math.ceil(result.total/pageSize));
    if(panel.page>max){panel.page=max;await load(side);return;}
    panel.rows=result.rows;
  }catch(e){if(generation===generations[side]){panel.error=message(e);panel.total=0;}}
  finally{if(generation===generations[side])panel.loading=false;}
}
function search(side:'left'|'right'){const p=panels.value[side];p.applied=p.search.trim();p.page=1;void load(side);}
function move(side:Side,delta:number){const p=panels.value[side];if(p.loading||saving.value)return;p.page+=delta;void load(side);}
function switchKind(next:RelationKind){if(saving.value||next===kind.value)return;kind.value=next;left.value=null;right.value=null;notice.value='';error.value='';for(const s of ['left','right','linked'] as const)clear(s);void load('left');}
function chooseLeft(row:RelationOption){if(saving.value)return;left.value=row;right.value=null;notice.value='';error.value='';clear('right');clear('linked');void load('linked');if(row.active&&props.canUpdate)void load('right');}
async function mutate(row:RelationOption,link:boolean){
  if(!left.value||!props.canUpdate||saving.value||link&&(!left.value.active||!row.active))return;
  if(!link&&!confirm(`Убрать связь с «${row.name}»? Сохранённые документы не изменятся.`))return;
  saving.value=true;error.value='';notice.value='';
  try{const result=await $fetch<{changed:boolean}>(endpoint,{method:'POST',headers:{'x-space-rrd':'1'},body:{kind:kind.value,leftId:left.value.id,rightId:row.id,link},retry:0});notice.value=result.changed?(link?'Связь добавлена.':'Связь удалена.'):'Связь уже находится в указанном состоянии.';right.value=null;await load('linked');}
  catch(e){error.value=message(e);}finally{saving.value=false;}
}
onMounted(()=>void load('left'));
onBeforeUnmount(()=>{for(const s of ['left','right','linked'] as const)generations[s]++;});

errors(()=>error.value)
notices(()=>notice.value)
</script>
<template>
<section class="rrd-relations">
  <div class="flex flex-wrap gap-2"><UButton v-for="k in relationKinds" :key="k" :variant="kind===k?'solid':'outline'" :color="kind===k?'primary':'neutral'" :disabled="saving" @click="switchKind(k)">{{ relationLabels[k].title }}</UButton></div>
  <p class="text-sm text-muted">Связи используются для подбора значений в карточке РРД. Удаление связи не изменяет ранее сохранённые документы.</p>
  <p v-if="error" role="alert" class="text-error text-sm">{{ error }}</p><p v-if="notice" role="status" class="text-success text-sm">{{ notice }}</p>
  <div class="relation-grid">
    <section class="relation-panel">
      <h2 class="font-medium">1. {{ labels.left }}</h2>
      <form class="flex gap-2" @submit.prevent="search('left')"><input v-model="panels.left.search" maxlength="500" placeholder="Поиск позиции" class="min-w-0 flex-1" :disabled="saving"/><UButton type="submit" :disabled="saving" icon="lucide:search">Найти</UButton></form>
      <p v-if="panels.left.error" role="alert" class="text-error">{{ panels.left.error }}</p>
      <div class="relation-scroll"><p v-if="panels.left.loading">Загрузка…</p><button v-for="row in panels.left.rows" :key="row.id" type="button" :disabled="saving" :aria-pressed="left?.id===row.id" class="relation-option" :class="{'selected':left?.id===row.id}" @click="chooseLeft(row)">{{ row.name }} <span v-if="!row.active" class="text-muted">(неактивна / недоступна)</span></button><p v-if="!panels.left.loading&&!panels.left.rows.length&&!panels.left.error">Нет позиций.</p></div>
      <div class="relation-footer"><UButton size="xs" :disabled="saving||panels.left.loading||panels.left.page===1" @click="move('left',-1)">Назад</UButton><span>{{ panels.left.page }} / {{ Math.max(1,Math.ceil(panels.left.total/pageSize)) }} · {{ panels.left.total }}</span><UButton size="xs" :disabled="saving||panels.left.loading||panels.left.page*pageSize>=panels.left.total" @click="move('left',1)">Вперёд</UButton></div>
    </section>
    <section class="relation-panel">
      <h2 class="font-medium">2. Связанные позиции — {{ labels.right }}</h2>
      <p v-if="!left" class="text-muted">Выберите позицию слева.</p>
      <template v-else><p class="break-words">{{ left.name }}<span v-if="!left.active" class="text-muted"> (неактивна)</span></p><p v-if="panels.linked.error" role="alert" class="text-error">{{ panels.linked.error }}</p>
      <div class="relation-scroll"><p v-if="panels.linked.loading">Загрузка…</p><div v-for="row in panels.linked.rows" :key="row.id" class="flex items-center justify-between gap-2 border-b border-default py-2"><span class="min-w-0 break-words">{{ row.name }}<span v-if="!row.active" class="text-muted"> (неактивна)</span></span><UButton v-if="canUpdate" size="xs" variant="ghost" color="neutral" :disabled="saving" @click="mutate(row,false)">Отвязать</UButton></div><p v-if="!panels.linked.loading&&!panels.linked.rows.length&&!panels.linked.error">Связей нет.</p></div>
      <div class="relation-footer"><UButton size="xs" :disabled="saving||panels.linked.loading||panels.linked.page===1" @click="move('linked',-1)">Назад</UButton><span>{{ panels.linked.page }} / {{ Math.max(1,Math.ceil(panels.linked.total/pageSize)) }} · {{ panels.linked.total }}</span><UButton size="xs" :disabled="saving||panels.linked.loading||panels.linked.page*pageSize>=panels.linked.total" @click="move('linked',1)">Вперёд</UButton></div></template>
    </section>
    <section v-if="canUpdate" class="relation-panel">
      <h2 class="font-medium">3. Добавить связь — {{ labels.right }}</h2>
      <p v-if="!left?.active" class="text-muted">Выберите активную позицию слева.</p>
      <template v-else><form class="flex gap-2" @submit.prevent="search('right')"><input v-model="panels.right.search" maxlength="500" placeholder="Поиск позиции" class="min-w-0 flex-1" :disabled="saving"/><UButton type="submit" :disabled="saving" icon="lucide:search">Найти</UButton></form><p v-if="panels.right.error" role="alert" class="text-error">{{ panels.right.error }}</p>
      <div class="relation-scroll"><p v-if="panels.right.loading">Загрузка…</p><button v-for="row in panels.right.rows" :key="row.id" type="button" :disabled="saving" :aria-pressed="right?.id===row.id" class="relation-option" :class="{'selected':right?.id===row.id}" @click="right=row">{{ row.name }}</button><p v-if="!panels.right.loading&&!panels.right.rows.length&&!panels.right.error">Нет позиций.</p></div>
      <div class="relation-footer"><UButton size="xs" :disabled="saving||panels.right.loading||panels.right.page===1" @click="move('right',-1)">Назад</UButton><span>{{ panels.right.page }} / {{ Math.max(1,Math.ceil(panels.right.total/pageSize)) }} · {{ panels.right.total }}</span><UButton size="xs" :disabled="saving||panels.right.loading||panels.right.page*pageSize>=panels.right.total" @click="move('right',1)">Вперёд</UButton></div>
      <UButton :disabled="!right||saving" :loading="saving" icon="lucide:link" @click="right&&mutate(right,true)">Добавить связь{{ right?' — '+right.name:'' }}</UButton></template>
    </section>
  </div>
</section>
</template>
<style scoped>
.rrd-relations{display:flex;flex:1;min-height:0;flex-direction:column;gap:8px}.relation-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:8px;flex:1;min-height:280px}.relation-panel{display:flex;flex-direction:column;gap:8px;min-width:0;min-height:0;padding:10px;border:1px solid var(--space-erg-line,var(--ui-border));background:var(--space-erg-raised,var(--ui-bg-elevated));border-radius:6px}.relation-scroll{flex:1;min-height:100px;max-height:50vh;overflow:auto}.relation-option{display:block;width:100%;padding:7px 8px;text-align:left;overflow-wrap:anywhere;border-bottom:1px solid var(--space-erg-line,var(--ui-border));cursor:pointer}.relation-option:hover,.relation-option.selected{background:var(--ui-bg-accented);color:var(--ui-text-highlighted)}.relation-option.selected{box-shadow:inset 3px 0 var(--ui-primary)}.relation-footer{display:flex;align-items:center;justify-content:space-between;gap:4px;font-size:12px;flex-wrap:wrap}.relation-panel input{border:1px solid var(--space-erg-line,var(--ui-border));border-radius:5px;padding:5px 8px;background:var(--space-erg-panel,var(--ui-bg));color:inherit}
</style>
