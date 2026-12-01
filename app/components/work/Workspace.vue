<script setup lang="ts">
import ShareButton from '~/components/common/ShareButton.vue';
import { positiveShareId } from '~~/shared/utils/chat-share';
const shareRoute = useRoute();
import OdisAssignments from './OdisAssignments.vue';
import WorkName from '../upts/WorkName.vue';
import { ref,computed } from 'vue';
import type { WorkTaskDTO,WorkProjectDTO } from '~~/shared/types/work';
import { WORK_STATUSES,workUserName } from '~~/shared/types/work';
import { formatWorkDate,dateKey } from '~~/shared/utils/work-board';
import ProjectFiles from './ProjectFiles.vue';
import Calendar from './Calendar.vue';import Board from './Board.vue';import Timeline from './Timeline.vue';import TaskEditor from './TaskEditor.vue';import ProjectEditor from './ProjectEditor.vue';import Members from './Members.vue';import Invitations from './Invitations.vue';
const {projectDepartment,pinnedView,pinView,context,projects,project,tasks,tab,view,selectedDepartment,archived,completed,search,today,loading,error,saveError,saving,taskTotal,projectTotal,contextLabel,loadProjects,loadTasks,reload,initialize,openProject,selectTab,move,toggleArchive}=useWorkWorkspace();
const editorRef=ref<InstanceType<typeof TaskEditor>|null>(null);
const taskEditor=ref(false),task=ref<WorkTaskDTO|null>(null),projectEditor=ref(false),editingProject=ref<WorkProjectDTO|null>(null),archiveConfirm=ref(false),detailLoading=ref(false);
const route=useRoute();const visibleProjects=computed(()=>projects.value);
const tabs=[{key:'mine',label:'Мои задачи'},{key:'department',label:'Задачи отдела'},{key:'projects',label:'Проекты'}] as const;
async function editTask(t?:Pick<WorkTaskDTO,'id'>){error.value='';if(t){detailLoading.value=true;try{task.value=await $fetch<WorkTaskDTO>('/api/work/tasks/'+t.id);if(task.value.projectId&&!projects.value.some(p=>p.id===task.value?.projectId)){projects.value.push(await $fetch<WorkProjectDTO>('/api/work/projects/'+task.value.projectId));}}catch(e:any){error.value=e.data?.message||'Не удалось открыть задачу.';return;}finally{detailLoading.value=false;}}else task.value=null;taskEditor.value=true;}
let sharedOpened=false;watch(context,c=>{const id=positiveShareId(shareRoute.query.shareTask);if(c&&id&&!sharedOpened){sharedOpened=true;void editTask({id});}},{immediate:true,flush:'post'});
function editProject(p:WorkProjectDTO|null=null){editingProject.value=p;projectEditor.value=true;}
async function taskSaved(){taskEditor.value=false;await reload();}
async function projectSaved(p:WorkProjectDTO){projectEditor.value=false;await reload();if(taskEditor.value){if(!projects.value.some(x=>x.id===p.id))projects.value.push(p);editorRef.value?.useProject(p);}else await openProject(p);}
async function invitationAccepted(id:number){try{await reload();await openProject(await $fetch<WorkProjectDTO>('/api/work/projects/'+id));}catch{error.value='Приглашение принято. Обновите список проектов.';}}
async function archive(){archiveConfirm.value=false;await toggleArchive();}
</script>
<template><section class="work-root work-workspace">
 <header class="work-page-head work-page-head--centered">
  <div class="work-heading"><h1>Задачи и проекты</h1><p class="work-muted">Личная работа и общие проекты — в одном месте</p></div>
  <nav class="work-tabs" aria-label="Раздел задач"><button v-for="t in tabs" :key="t.key" :aria-pressed="tab===t.key" @click="selectTab(t.key)">{{ t.label }}</button></nav>
 <div class="work-actions work-header-actions"><button :disabled="loading||!context" data-space-stat="work.refresh" aria-label="Обновить список" @click="context?reload():initialize()">Обновить</button><button v-if="context" class="work-primary" :disabled="detailLoading||!!project&&!project.canCreateTask" data-space-stat="work.task.create" @click="editTask()">+ Задача</button><button v-if="context" data-space-stat="work.project.create" @click="editProject()">+ Проект</button><Invitations v-if="context" @accepted="invitationAccepted"/></div>
 </header>
 <p v-if="error||saveError" role="alert" class="work-error">{{ error||saveError }}</p>
 <div v-if="context" class="work-body">
  <template v-if="tab==='projects'&&!project"><div class="work-toolbar"><h2>Доступные проекты</h2><label class="work-check"><input v-model="archived" type="checkbox"/>Архив</label><label>Подразделение<select v-model="projectDepartment"><option :value="null">Все доступные проекты</option><option v-for="d in context.departments" :key="d.id" :value="d.id">{{ d.name }}</option></select></label></div>
   <div class="work-project-grid"><button v-for="p in visibleProjects" :key="p.id" class="work-project-card" :style="{'--project-color':p.color}" @click="openProject(p)"><span class="work-project-tag">{{ p.group?.name||p.department?.name|| (p.scope==='PRIVATE'?'Личный проект':'Командный проект') }}</span><h2>{{ p.name }}</h2><p>{{ p.description||'Добавьте цель и ожидаемый результат проекта' }}</p><footer><span>{{ p.members.length+1 }} участн.</span><span>{{ formatWorkDate(p.dueDate)||'Срок не задан' }}</span></footer></button></div>
   <div v-if="!visibleProjects.length&&!loading" class="work-empty"><h2>{{ projectDepartment ? 'В этом подразделении проектов нет' : 'Начните с первого проекта' }}</h2><button v-if="projectDepartment" @click="projectDepartment=null">Показать все доступные проекты</button><p>Определите цель, добавьте задачи и пригласите участников.</p><button class="work-primary" data-space-stat="work.project.create" @click="editProject()">Создать проект</button></div>
   <button v-if="projects.length<projectTotal" @click="loadProjects(true).catch(()=>error='Не удалось загрузить проекты.')">Ещё проекты ({{ projects.length }} / {{ projectTotal }})</button>
  </template>
  <template v-else>
   <OdisAssignments v-if="tab==='mine'&&!project"/>
   <header v-if="project" class="work-project-header" :style="{'--project-color':project.color}"><button @click="project=null;selectTab('projects')">← Все проекты</button><h2>{{ project.name }}</h2><p>{{ project.description }}</p><div class="work-actions"><ShareButton kind="work-project" :id="project.id"/><span>{{ project.archivedAt?'Архив · только чтение':project.group?.name||project.department?.name||'Проект' }}</span><button v-if="project.canManage&&!project.archivedAt" @click="editProject(project)">Настройки</button><button v-if="project.canManage" @click="archiveConfirm=true">{{ project.archivedAt?'Восстановить':'В архив' }}</button></div><div v-if="archiveConfirm" class="work-confirm"><p>{{ project.archivedAt?'Восстановить проект?':'Перевести проект в архив? Задачи останутся доступны для чтения.' }}</p><button :disabled="saving" @click="archive">Подтвердить</button><button @click="archiveConfirm=false">Отмена</button></div></header>
   <div class="work-toolbar"><div class="work-view-switch" aria-label="Представление задач"><button class="work-pin" v-if="['time','status','list'].includes(view)" :aria-pressed="pinnedView===view" :title="pinnedView===view?'Открепить представление':'Закрепить представление по умолчанию'" :aria-label="pinnedView===view?'Открепить представление':'Закрепить представление по умолчанию'" @click="pinView"><Icon :name="pinnedView===view?'lucide:pin-off':'lucide:pin'" /></button><button :aria-pressed="view==='time'" @click="view='time'">По дням</button><button :aria-pressed="view==='status'" @click="view='status'">По состоянию</button><button :aria-pressed="view==='list'" @click="view='list'">Список</button><button v-if="project" :aria-pressed="view==='timeline'" @click="view='timeline'">План</button><button v-if="project" :aria-pressed="view==='members'" data-space-stat="work.project.members" @click="view='members'">Участники</button><button v-if="project" :aria-pressed="view==='files'" data-space-stat="work.project.files" @click="view='files'">Файлы</button></div>
    <label v-if="tab==='department'&&!project">Подразделение<select v-model="selectedDepartment"><option :value="null">Выберите отдел</option><option v-for="d in context.departments" :key="d.id" :value="d.id">{{ d.name }}</option></select></label>
    <div v-if="view!=='members'&&view!=='files'" class="work-search"><Icon name="lucide:search" aria-hidden="true"/><input v-model="search" type="search" aria-label="Поиск задач" placeholder="Поиск по названию задачи"/></div><label v-if="view!=='members'&&view!=='files'" class="work-check"><input v-model="completed" type="checkbox"/>Показывать готовые</label>
   </div>
   <p v-if="tab==='department'&&!selectedDepartment&&!project" class="work-empty">Выберите подразделение. Будут показаны только доступные вам задачи.</p>
   <p v-if="tab==='mine'" class="work-muted">Ваши задачи из всех проектов и подразделений. Личные задачи видны только вам.</p>
   <p v-if="loading||detailLoading" role="status">Загрузка…</p>
   <ProjectFiles v-if="view==='files'&&project" :key="project.id" :project="project"/>
   <Members v-else-if="view==='members'&&project" :project="project" :user-id="context.userId" @changed="reload" @settings="editProject(project)"/>
   <Timeline v-else-if="view==='timeline'" :tasks="tasks" :today="today" @open="editTask"/>
   <div v-else-if="view==='list'" class="work-table-wrap"><table><thead><tr><th>Задача</th><th>Проект</th><th>Исполнитель</th><th>Состояние</th><th>План</th><th>Срок</th></tr></thead><tbody><tr v-for="t in tasks" :key="t.id"><td><button @click="editTask(t)"><WorkName :meta="t.uptsWorkMeta" :emphasize="!!t.uptsContractId">{{ t.title }}</WorkName></button><ShareButton kind="work-task" :id="t.id" icon-only/></td><td>{{ t.project?.name||'Самостоятельная' }}</td><td>{{ workUserName(t.assignee) }}</td><td>{{ WORK_STATUSES[t.status as keyof typeof WORK_STATUSES] }}</td><td>{{ formatWorkDate(t.plannedDate)||'—' }}</td><td>{{ formatWorkDate(t.dueDate)||'—' }}</td></tr></tbody></table><p v-if="!tasks.length&&!loading" class="work-empty">Задач пока нет</p></div>
   <Calendar v-else-if="view==='time'" :tasks="tasks" :today="today" @open="editTask"/>
   <Board v-else :tasks="tasks" :mode="view==='status'?'status':'time'" :today="today" :busy="saving" @open="editTask" @move="move"/>
   <footer v-if="view!=='members'&&view!=='files'" class="work-list-footer"><span>Показано {{ tasks.length }} из {{ taskTotal }}</span><button v-if="tasks.length<taskTotal" :disabled="loading" @click="loadTasks(true)">Показать ещё</button><span v-if="tasks.length<taskTotal">Календарь, доска и план показывают только загруженные задачи. Для полного списка нажмите «Показать ещё».</span></footer>
  </template>
 </div>
 <p v-else-if="loading" class="work-empty" role="status">Открываем рабочее пространство…</p>
 <TaskEditor ref="editorRef" @create-project="editProject()" v-if="taskEditor&&context" :task="task" :projects="projects" :project="project" :context="context" @close="taskEditor=false" @saved="taskSaved"/>
 <ProjectEditor v-if="projectEditor&&context" :project="editingProject" :context="context" @close="projectEditor=false" @saved="projectSaved"/>
</section></template>
<style src="~/assets/css/work.css"></style>
