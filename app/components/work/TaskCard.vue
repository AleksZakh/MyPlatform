<script setup lang="ts">
import ShareButton from '~/components/common/ShareButton.vue';
import WorkName from '../upts/WorkName.vue';
import { workTaskColor, workTaskContext } from '~~/shared/types/work';
import type { WorkTaskDTO } from '~~/shared/types/work';
import { WORK_STATUSES, WORK_PRIORITIES, workUserName } from '~~/shared/types/work';
import { formatWorkDate,dateKey } from '~~/shared/utils/work-board';
defineProps<{task:WorkTaskDTO;today:string;busy?:boolean;newAssignment?:boolean}>();
const emit=defineEmits<{open:[WorkTaskDTO]}>();
function drag(e:DragEvent,id:number){e.dataTransfer?.setData('text/space-task',String(id));if(e.dataTransfer)e.dataTransfer.effectAllowed='move';}
</script>
<template><article class="work-card" :class="{'work-card--contract':task.uptsContractId,'work-card-new':newAssignment}" :style="{'--project-color':workTaskColor(task)}" :draggable="task.canEdit&&!busy" @dragstart="drag($event,task.id)">
 <span v-if="newAssignment" class="upts-new-assignment">Новое назначение</span><div class="work-card-top"><span class="work-project-tag">{{ workTaskContext(task) }}</span><span class="work-id">#{{ task.id }}</span><ShareButton kind="work-task" :id="task.id" icon-only/></div>
 <button class="work-card-title" type="button" @click="emit('open',task)"><WorkName :meta="task.uptsWorkMeta" :emphasize="!!task.uptsContractId">{{ task.title }}</WorkName></button>
 <div class="work-badges"><span>{{ WORK_STATUSES[task.status as keyof typeof WORK_STATUSES] }}</span><span v-if="task.priority!=='NORMAL'">{{ WORK_PRIORITIES[task.priority as keyof typeof WORK_PRIORITIES] }} приоритет</span></div>
 <p v-if="task.blockedReason" class="work-blocked">⏸ {{ task.blockedReason }}</p>
 <div class="work-card-foot"><span>{{ workUserName(task.assignee) }}</span><span v-if="task._count.comments">{{ task._count.comments }} комм.</span></div>
 <p v-if="task.plannedDate" class="work-muted">В плане: {{ formatWorkDate(task.plannedDate) }}</p>
 <p v-if="task.dueDate" :class="{'work-overdue':task.status!=='DONE'&&dateKey(task.dueDate)!<today}">Сдать до {{ formatWorkDate(task.dueDate) }}</p>
</article></template>

<style scoped>.work-card-new{outline:2px solid #3b82f6;outline-offset:2px}.upts-new-assignment{display:inline-block;background:#dbeafe;color:#1d4ed8;border-radius:4px;padding:2px 5px;font-size:11px}</style>
