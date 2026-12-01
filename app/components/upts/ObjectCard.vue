<script setup lang="ts">
import {TILE_FIELDS,DEFAULT_TILE_FIELDS,tileValue,type TileField} from '~~/shared/utils/upts-tile-fields';
import ShareButton from '~/components/common/ShareButton.vue';
import {OBJECT_STATUSES,OBJECT_STATUS_COLORS} from '~~/shared/utils/upts-object-status';
import { computed } from 'vue';
import type { UptsContractDTO } from '~~/shared/types/upts';
import type { WorkUser } from '~~/shared/types/work';
import { workUserName } from '~~/shared/types/work';
import { formatWorkDate,portalToday } from '~~/shared/utils/work-board';
const props=defineProps<{object:UptsContractDTO;owner?:WorkUser;count?:number;canManage?:boolean;newAssignment?:boolean;fields?:TileField[]}>();
const emit=defineEmits<{open:[];works:[];add:[];files:[];edit:[];view:[];remove:[]}>();
const title=computed(()=>props.object.objectDetails?.sourceCadastralNumber || props.object.number || props.object.name);
const creationDate=computed(()=>props.object.createdAt?formatWorkDate(portalToday(new Date(props.object.createdAt))):'Дата не указана');
const initials=computed(()=>workUserName(props.owner).split(/\s+/).filter(Boolean).slice(0,2).map(s=>s[0]).join(''));
const contractText=computed(()=>{
  const d=props.object.objectDetails;
  return [d?.basisContractNumber,d?.basisContractDate?'от '+formatWorkDate(d.basisContractDate):''].filter(Boolean).join(' ') || 'Не указан';
});
</script>
<template>
  <article class="upts-object-card" :class="{'upts-object-new':newAssignment}" :style="{'--object-status-color':OBJECT_STATUS_COLORS[object.objectStatus||'EMPTY']}" tabindex="0" @keydown.enter.self="emit('view')" @dblclick="!($event.target as HTMLElement).closest('button:not(.upts-object-card-title),a,input') && emit('view')">
    <div class="upts-object-card-body">
      <span v-if="newAssignment" class="upts-new-assignment">Новое назначение</span><header>
        <button class="upts-object-card-title" type="button" @click="emit('view')">{{ title }}</button>
        <button class="upts-object-card-count" type="button" :aria-label="'Работы объекта: '+(count || 0)" @click="emit('works')">{{ count || 0 }}</button>
      </header>
      <span class="upts-object-status" title="Статус по всем имеющимся работам объекта">{{OBJECT_STATUSES[object.objectStatus||'EMPTY']}}</span><p class="upts-object-card-period" title="Период работ">с {{ formatWorkDate(object.objectDetails?.workStartDate) || '—' }} по {{ formatWorkDate(object.dueDate) || '—' }}</p>
      <div class="upts-object-card-content">
        <dl><div v-for="field in (fields||DEFAULT_TILE_FIELDS)" :key="field"><dt>{{TILE_FIELDS[field]}}</dt><dd :title="tileValue(object,field)">{{tileValue(object,field)}}</dd></div></dl>
        <div class="upts-object-card-tools"><ShareButton kind="upts-object" :id="object.id" icon-only/>
          <button v-if="canManage" type="button" aria-label="Редактировать объект" title="Редактировать объект" @click.stop="emit('edit')"><Icon name="lucide:pencil" /></button>
          <button type="button" aria-label="Документы объекта" title="Документы объекта" @click.stop="emit('files')"><Icon name="lucide:folder-open" /></button>
          <button v-if="canManage" class="upts-object-card-delete" type="button" aria-label="Удалить объект" title="Удалить объект" @click.stop="emit('remove')"><Icon name="lucide:trash-2" /></button>
        </div>
      </div>
      <footer><button v-if="canManage" class="upts-object-card-add" type="button" @click="emit('add')">+ Работа</button><button v-else class="upts-object-card-add" type="button" @click="emit('works')">Работы</button><time :datetime="object.createdAt || undefined" title="Дата создания объекта">{{ creationDate }}</time><span v-if="owner" class="upts-object-card-person" :title="workUserName(owner)" :aria-label="workUserName(owner)">{{ initials }}</span></footer>
    </div>
  </article>
</template>
<style scoped>
.upts-object-card{border-left:4px solid var(--object-status-color)!important}.upts-object-status{font-size:10px;line-height:1.4;margin-top:3px;align-self:start;display:inline-flex;align-items:center;gap:5px}.upts-object-status:before{content:"";width:7px;height:7px;border-radius:50%;background:var(--object-status-color);flex:none}

.upts-object-new{outline:2px solid #3b82f6;outline-offset:2px}.upts-new-assignment{font-size:10px;color:#1d4ed8;background:#dbeafe;border-radius:4px;padding:2px 5px;align-self:start}

.upts-object-card{width:250px;min-height:240px;max-width:100%;min-width:0;border:1px solid var(--work-line);border-radius:9px;background:whitesmoke;box-shadow:0 2px 7px #80808055;align-self:start;transition:transform .15s,box-shadow .15s}
.upts-object-card:hover{transform:translateY(-2px);box-shadow:0 4px 10px #80808066}
.upts-object-card-body{min-height:240px;box-sizing:border-box;color:var(--work-text);border-radius:inherit;background:inherit;padding:10px;display:flex;flex-direction:column}
.upts-object-card header{display:flex;align-items:start;gap:6px}.upts-object-card button{border:0;background:transparent;padding:0;color:inherit;border-radius:4px}.upts-object-card .upts-object-card-title{font-size:14px;line-height:1.4;text-align:left;flex:1;min-width:0;font-weight:600;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere}.upts-object-card .upts-object-card-count{font-size:11px;line-height:18px;min-width:20px;padding:0 4px;border-radius:12px;background:var(--work-line);color:var(--work-text)}
.upts-object-card-period{font-size:11px;line-height:1.3;margin:5px 0 0;font-weight:600}
.upts-object-card-content{display:flex;gap:6px;margin-top:7px;flex:1;min-height:0}.upts-object-card dl{flex:1;min-width:0;margin:0;overflow:hidden}.upts-object-card dl>div+div{margin-top:5px}.upts-object-card dt{font-size:11px;opacity:.75;line-height:1.3}.upts-object-card dd{font-size:12px;line-height:1.4;margin:1px 0 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.upts-object-card-tools{display:flex;flex-direction:column;gap:9px;padding-bottom:5px}.upts-object-card-tools button{width:22px;height:22px;font-size:16px}.upts-object-card-tools .upts-object-card-delete{margin-top:auto;color:var(--space-danger,#b91c1c)}.upts-object-card footer{border-top:1px solid var(--work-line);margin-top:9px;padding-top:6px;display:flex;align-items:center;gap:7px;font-size:11px}.upts-object-card .upts-object-card-add{margin-right:auto;font-size:12px}.upts-object-card-person{border-radius:50%;width:23px;height:23px;display:grid;place-items:center;background:var(--work-line);color:var(--work-text);font-size:9px}.upts-object-card button:hover{color:var(--work-accent)}.upts-object-card:focus-visible{outline:2px solid var(--work-accent);outline-offset:2px}
:global(html.dark .upts-object-card){background:slategray;box-shadow:none}:global(html.dark .upts-object-card-body){color:#fff}:global(html.dark .upts-object-card:hover){box-shadow:var(--space-modal-shadow,0 0 24px 3px rgb(96 165 250 / .36))}
@media(prefers-reduced-motion:reduce){.upts-object-card{transition:none}}
</style>
