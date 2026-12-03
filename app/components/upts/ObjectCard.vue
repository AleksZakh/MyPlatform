<script setup lang="ts">
import {TILE_FIELDS,DEFAULT_TILE_FIELDS,tileValue,type TileField} from '~~/shared/utils/upts-tile-fields';
import ShareButton from '~/components/common/ShareButton.vue';
import UpcomingWorks from './UpcomingWorks.vue';
import ObjectAuthor from './ObjectAuthor.vue';
import {OBJECT_STATUS_COLORS,OBJECT_STATUS_TINTS,OBJECT_STATUS_DARK_TINTS} from '~~/shared/utils/upts-object-status';
import { computed } from 'vue';
import type { UptsContractDTO } from '~~/shared/types/upts';
import type { WorkUser } from '~~/shared/types/work';
import { workUserName } from '~~/shared/types/work';
const props=defineProps<{object:UptsContractDTO;owner?:WorkUser;count?:number;canManage?:boolean;canDelete?:boolean;canCreate?:boolean;newAssignment?:boolean;fields?:TileField[]}>();
const emit=defineEmits<{open:[];works:[];add:[];files:[];edit:[];view:[];remove:[];task:[number]}>();
const selectedFields=computed(()=>(props.fields??DEFAULT_TILE_FIELDS).filter(field=>field!=='count'));
const workCount=computed(()=>props.object.workProgress?props.object.workProgress.total+props.object.workProgress.cancelled:props.count??0);
const value=(field:TileField)=>tileValue(props.object,field,props.owner?workUserName(props.owner):undefined,props.count);
const segments=computed(()=>{const p=props.object.workProgress;return p?.total?[
 {key:'done',label:'Выполнены',count:p.done,color:'#7fa58d'},
 {key:'review',label:'На проверке',count:p.review,color:'#a18db6'},
 {key:'active',label:'В работе',count:p.active,color:'#799ab8'},
 {key:'todo',label:'Запланированы',count:p.todo,color:'#a8b3bf'}
].filter(s=>s.count).map(s=>({...s,width:100*s.count/p.total})):[];});
const progressTitle=computed(()=>segments.value.map(s=>s.label+': '+s.count).join('; ')+(props.object.workProgress?.cancelled?'; отменены: '+props.object.workProgress.cancelled:'')+'. Процент: выполненные / все неотменённые работы. Проверка не считается выполнением.');
</script>
<template>
 <article class="upts-object-card" :class="{'upts-object-new':newAssignment}" tabindex="0" :style="{'--object-color':OBJECT_STATUS_COLORS[object.objectStatus||'EMPTY'],'--object-tint':OBJECT_STATUS_TINTS[object.objectStatus||'EMPTY'],'--object-dark-tint':OBJECT_STATUS_DARK_TINTS[object.objectStatus||'EMPTY']}" aria-label="Карточка объекта" @keydown.enter.self="emit('view')" @dblclick="!($event.target as HTMLElement).closest('button,a,input') && emit('view')">
  <div class="upts-object-card-content">
   <dl><div v-for="(field,i) in selectedFields" :key="field" :class="{'first-field':i===0}">
    <dt>{{TILE_FIELDS[field]}}</dt>
    <dd><UpcomingWorks v-if="field==='upcoming'" :object="object" @open="emit('task',$event)" @all="emit('view')"/><button v-else type="button" :class="{'upts-object-card-title':i===0}" :title="value(field)" @click="emit('view')"><span v-if="field==='status'" class="status-dot" :style="{background:OBJECT_STATUS_COLORS[object.objectStatus||'EMPTY']}"/>{{value(field)}}</button>
     <div v-if="field==='progress' && object.workProgress?.total" class="object-progress" role="progressbar" aria-label="Выполнение работ объекта" :aria-valuenow="object.workProgress.percent" :aria-valuemin="0" :aria-valuemax="100" :aria-valuetext="value(field)" :title="progressTitle"><span v-for="segment in segments" :key="segment.key" :style="{width:segment.width+'%',background:segment.color}"/></div>
     <small v-if="field==='progress'&&object.workProgress?.total" :title="progressTitle">{{segments.map(s=>s.label+': '+s.count).join(' · ')}}</small>
    </dd>
   </div></dl>
   <div class="upts-object-card-tools"><button type="button" aria-label="Открыть карточку объекта" title="Открыть карточку объекта" @click="emit('view')"><Icon name="lucide:panels-top-left"/></button><button type="button" class="upts-work-count" :aria-label="'Работы объекта: '+workCount" :title="'Количество работ: '+workCount" @click="emit('view')">{{workCount}}</button><ShareButton kind="upts-object" :id="object.id" icon-only/>
    <button v-if="canManage" type="button" aria-label="Редактировать объект" title="Редактировать объект" @click.stop="emit('edit')"><Icon name="lucide:pencil"/></button>
    <button type="button" aria-label="Документы объекта" title="Документы объекта" @click.stop="emit('files')"><Icon name="lucide:folder-open"/></button>
    <button v-if="canDelete" class="upts-object-card-delete" type="button" aria-label="Удалить объект" title="Удалить объект" @click.stop="emit('remove')"><Icon name="lucide:trash-2"/></button>
   </div>
  </div>
  <footer><button v-if="canManage && canCreate" type="button" @click="emit('add')">+ Работа</button><button v-else type="button" @click="emit('works')">Работы</button><ObjectAuthor :author="object.author" :owner="owner"/></footer>
 </article>
</template>
<style scoped>
.upts-object-card{width:250px;height:360px;display:flex;flex-direction:column;max-width:100%;min-width:0;padding:10px;box-sizing:border-box;border:1px solid var(--work-line);border-radius:9px;background:var(--object-tint);border-left:4px solid var(--object-color);box-shadow:0 2px 7px #80808055;color:var(--work-text);align-self:start}
.upts-object-new{outline:2px solid #799ab8;outline-offset:2px}.upts-object-card-content{display:flex;gap:8px;flex:1;min-height:0}.upts-object-card dl{flex:1;min-width:0;margin:0;overflow-y:auto;overflow-x:hidden;scrollbar-width:thin;scrollbar-color:#8a99aa66 transparent;padding-right:3px}.upts-object-card dl>div+div{margin-top:7px}.upts-object-card dt{font-size:11px;opacity:.75}.upts-object-card dd{margin:1px 0 0;font-size:12px}.upts-object-card button{border:0;background:transparent;color:inherit;font-size:inherit;font-weight:400;padding:0;border-radius:4px;cursor:pointer}.upts-object-card dd button{text-align:left;max-width:100%;overflow-wrap:anywhere}.upts-object-card .first-field dd>button{font-weight:700;font-size:14px}.upts-object-card .first-field dd{font-weight:700}.upts-object-card button:hover{color:var(--work-accent)}.upts-object-card button:focus-visible,.upts-object-card:focus-visible{outline:2px solid var(--work-accent);outline-offset:2px}.upts-object-card-tools{display:flex;flex-direction:column;gap:9px}.upts-object-card-tools button{width:22px;height:22px;font-size:16px}.upts-object-card-tools .upts-object-card-delete{margin-top:auto;color:var(--space-danger,#b91c1c)}.upts-object-card footer{display:flex;justify-content:space-between;align-items:center;flex:none;min-height:23px;border-top:1px solid var(--work-line);margin-top:9px;padding-top:6px;font-size:12px}.status-dot{display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:5px}.object-progress{display:flex;height:7px;border-radius:6px;overflow:hidden;margin-top:6px;background:#e2e8f0}.object-progress span{height:100%}.upts-object-card small{display:block;font-size:10px;font-weight:400;margin-top:4px;line-height:1.4}
:global(html.dark .upts-object-card){background:var(--object-dark-tint);color:#fff;box-shadow:none}
.first-field :deep(.upcoming-works button:not(.upcoming-more)){font-weight:700}
.upts-object-card-tools .upts-work-count{font-size:10px;font-weight:600;line-height:20px;border-radius:10px;background:var(--work-line);min-width:22px;width:auto;max-width:36px;height:20px;padding:0 3px;flex:none;font-variant-numeric:tabular-nums}
.upts-object-card dl::-webkit-scrollbar{width:4px;height:4px}
.upts-object-card dl::-webkit-scrollbar-track,.upts-object-card dl::-webkit-scrollbar-corner{background:transparent;border:0}
.upts-object-card dl::-webkit-scrollbar-thumb{background:#8a99aa66;border:0;border-radius:8px}
.upts-object-card dl::-webkit-scrollbar-thumb:hover{background:#8a99aaa6}
.upts-object-card dl::-webkit-scrollbar-button{display:none;width:0;height:0}
@supports selector(::-webkit-scrollbar){.upts-object-card dl{scrollbar-width:auto;scrollbar-color:auto}}
</style>
