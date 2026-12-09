<script setup lang="ts">
import ReferenceLibrary from './ReferenceLibrary.vue';
import {OBJECT_STATUSES} from '~~/shared/utils/upts-object-status';
import {useUptsAssignments} from '~/composables/useUptsAssignments';
import { positiveShareId } from '~~/shared/utils/chat-share';
const shareRoute = useRoute();
import WorkName from './WorkName.vue';
import ObjectPicker from './ObjectPicker.vue';
import ObjectPagination from './ObjectPagination.vue';
import AssetCases from './AssetCases.vue';
import DocumentExport from './DocumentExport.vue';
import ReportBuilder from './ReportBuilder.vue';
import EventJournal from './EventJournal.vue';
import { uptsContractColor } from '~~/shared/utils/upts-color';
import { workTaskColor, workTaskContext } from '~~/shared/types/work';
import { useUptsWorkspace } from '~/composables/useUptsWorkspace';
import {
  UPTS_TYPES,
  UPTS_STATUSES,
  UPTS_AXES,
  UPTS_READINESS,
  type UptsSnapshot,
  type UptsProjectDTO,
  type UptsObjectLink,
  type UptsContractDTO,
} from '~~/shared/types/upts';
import {
  WORK_STATUSES,
  workUserName,
  type WorkContext,
  type WorkProjectDTO,
  type WorkTaskDTO,
  type WorkUser,
} from '~~/shared/types/work';
import { taskSummary } from '~~/shared/utils/upts';
import { formatWorkDate, portalToday } from '~~/shared/utils/work-board';
import Board from '../work/Board.vue';
import Timeline from '../work/Timeline.vue';
import Calendar from '../work/Calendar.vue';
import TaskEditor from '../work/TaskEditor.vue';
import ProjectEditor from '../work/ProjectEditor.vue';
import ProjectFiles from '../work/ProjectFiles.vue';
import Members from '../work/Members.vue';
import Modal from '../work/Modal.vue';
import ObjectEditor from './ObjectEditor.vue';
import ObjectOverview from './ObjectOverview.vue';
import ObjectCard from './ObjectCard.vue';
import ObjectRegistryTable from './ObjectRegistryTable.vue';
import {useUptsRegistryView} from '~/composables/useUptsRegistryView';
import TileFieldsEditor from './TileFieldsEditor.vue';
import {useUptsTileFields} from '~/composables/useUptsTileFields';
import ContractEditor from './ContractEditor.vue';
import TemplateEditor from './TemplateEditor.vue';
import WorkLibrary from './WorkLibrary.vue';
import ContractWorks from './ContractWorks.vue';
import { ref,computed,watch } from 'vue';
import { UPTS_CONTRACT_TYPES } from '~~/shared/types/upts-library';
const contractWorks = ref(false);
const {
  documentType, objectStatus, selectedContractId, allContracts, contract, openContract, contractStats, contractSaved,
  context,
  data,
  loading,
  error,
  section,
  view,
  selectedId,
  employeeId,
  search,
  archived,
  project,
  filtered,
  summary,
  projects,
  tasks,
  canManage,
  people,
  employeeRows,
  attention,
  nearest,
  objectRows,
  contractRows, pagedContractRows, contractPage, contractPageSize, contractTotal, loadPeople, registryDocumentTypes, loadDocumentTypes,
  nav,
  projectEditor,
  editingProject,
  taskEditor,
  editingTask,
  taskProject,
  objectEditor,
  editingObject,
  contractEditor,
  editingContract,
  templateEditor,
  demoConfirm,
  connectModal,
  available,
  connectId,
  activeContract,
  taskEditorRef,
  saveError,
  saving,
  load,
  openProject,
  editProject,
  projectSaved,
  editTask,
  taskSaved,
  move,
  demo,
  connect,
  connectChosen,
  editObject,
  editContract,
  showFiles,
  clearFilters,
  initials,
  projectStats,
  statusClass,
} = useUptsWorkspace();
const reportRoute=useRoute();
const documentExport=ref(false),eventJournal=ref(false),reportBuilder=ref(reportRoute.query.reports==='1');
const initialReportId=computed(()=>typeof reportRoute.query.reportId==='string'?reportRoute.query.reportId:undefined);
watch(()=>[reportRoute.query.reports,reportRoute.query.reportId],()=>{if(reportRoute.query.reports==='1')reportBuilder.value=true;});
const documentTypes=computed(()=>[...new Set([...registryDocumentTypes.value,...allContracts.value.flatMap(c=>c.documentTypes||[]),...(documentType.value?[documentType.value]:[])])].sort((a,b)=>a.localeCompare(b,'ru')));
const exportFilters=computed(()=>({projectId:selectedId.value||undefined,contractId:selectedContractId.value||undefined,employeeId:employeeId.value||undefined,q:search.value,documentType:documentType.value,objectStatus:objectStatus.value,archived:archived.value?'1':'0'}));
const assetLinkId=ref<number|null>(null);
const overviewId=ref<number|null>(null),deletingObject=ref<UptsContractDTO|null>(null),deleteError=ref(''),deleteBusy=ref(false);
const registryView=useUptsRegistryView(computed(()=>context.value?.userId));
const tileSettings=ref(false);
const tileFields=useUptsTileFields(computed(()=>context.value?.userId));
const assignments=useUptsAssignments(computed(()=>context.value?.userId));
let openedShare='';
watch([context,()=>shareRoute.query.shareTask,()=>shareRoute.query.shareObject],()=>{if(!context.value)return;const taskId=positiveShareId(shareRoute.query.shareTask),objectId=positiveShareId(shareRoute.query.shareObject),key=taskId?'task:'+taskId:objectId?'object:'+objectId:'';if(key&&key!==openedShare){openedShare=key;if(taskId)void editTask({id:taskId});else overviewId.value=objectId;}},{immediate:true,flush:'post'});
watch(assignments.taskIds,(ids,old)=>{if([...ids].some(id=>!old?.has(id)))void load();});
watch([editingTask,taskEditor,assignments.taskIds],()=>{const t=editingTask.value;if(t&&taskEditor.value)void assignments.read(t.id);});

const overviewRef=ref<InstanceType<typeof ObjectOverview>|null>(null);
async function saveWorkAndRefresh(){await taskSaved();await overviewRef.value?.refresh();}
const returnOverviewId=ref<number|null>(null);
function editFromOverview(object:UptsContractDTO){returnOverviewId.value=object.id;overviewId.value=null;editContract(object);}
function closeContractEditor(){contractEditor.value=false;if(returnOverviewId.value){overviewId.value=returnOverviewId.value;returnOverviewId.value=null;}}
async function saveContractAndReturn(object:UptsContractDTO){const id=returnOverviewId.value;returnOverviewId.value=null;await contractSaved(object);if(id)overviewId.value=id;}
async function removeObject(){if(!deletingObject.value)return;deleteBusy.value=true;deleteError.value='';try{await $fetch(`/api/upts/contracts/${deletingObject.value.id}`,{method:'DELETE',headers:{'x-space-work':'1'},body:{version:deletingObject.value.version}});deletingObject.value=null;overviewId.value=null;await load();}catch(e:any){deleteError.value=e.data?.message||'Не удалось удалить объект.';}finally{deleteBusy.value=false;}}
</script>
<template>
  <section class="work-root upts-root">
    <header class="upts-topbar">
      <nav class="upts-module-links" aria-label="Разделы УПТС">
        <NuxtLink
          to="/"
          class="upts-home"
          aria-label="На главную Space"
          title="На главную Space"
        >
          <Icon name="lucide:arrow-left" />
        </NuxtLink>
        <button
          v-for="n in nav"
          :key="n.key"
          :aria-current="section === n.key ? 'page' : undefined"
          @click="section = n.key"
        >
          <Icon :name="n.icon" /><span>{{ n.label }}</span>
          <small v-if="n.key === 'contracts'">{{ contractTotal }}</small>
        </button>
      </nav>
      <div class="upts-module-tools work-actions">
        <button @click="reportBuilder=true"><Icon name="lucide:chart-no-axes-combined" /> Отчёты</button>
        <NuxtLink
          to="/projects"
          class="upts-space-link"
          title="Все задачи Space"
          aria-label="Все задачи Space"
        >
          <Icon name="lucide:external-link" />
        </NuxtLink>
        <button :disabled="loading || !!error" title="Экспорт документов УПТС" aria-label="Экспорт документов УПТС" @click="documentExport=true"><Icon name="streamline-freehand-color:database-hand" size="24" /><Icon name="material-symbols:line-end-arrow-notch" /><Icon name="vscode-icons:file-type-excel2" size="24" /></button>
        <button v-if="context?.uptsRights?.CREATE" class="work-primary" @click="editContract()">
          + Объект
        </button>
      </div>
    </header>
    <main class="upts-main">
      <header class="upts-heading">
        <div class="upts-heading-row"><h1>Учёт земельно-кадастровых работ</h1>
        <div v-if="!loading && !error && context && !['library','references'].includes(section)" class="upts-header-metrics" aria-label="Статистика по фильтру">
          <article title="Количество объектов в текущей выборке"><span>{{ section==='objects' ? 'Участков и сооружений' : 'Объектов' }}</span><strong>{{ section==='objects' ? (data.screen?.page.total ?? objectRows.length) : contractTotal }}</strong></article>
          <article v-if="!data.registry && (!data.screen || ['overview','tasks','employees','projects'].includes(section))" :title="summary.unassigned+' задач без исполнителя'"><span>Открытых задач</span><strong>{{ summary.active }}</strong></article>
          <article v-if="!data.registry && (!data.screen || ['overview','tasks','employees','projects'].includes(section))" class="upts-metric-danger" title="По сроку задачи"><span>Просрочено</span><strong>{{ summary.overdue }}</strong></article>
          <article v-if="!data.registry && (!data.screen || ['overview','tasks','employees','projects'].includes(section))" title="Указано препятствие"><span>Требуют внимания</span><strong>{{ summary.blocked }}</strong></article>
          <article v-if="!data.registry && (!data.screen || ['overview','tasks','employees','projects'].includes(section))" title="Выполнено задач / всего задач"><span>Выполнено</span><strong>{{ summary.done }}<small> / {{ summary.total }}</small></strong></article>
        </div>
        <button class="upts-events-button" @click="eventJournal=true"><Icon name="lucide:list" /> Журнал событий</button></div>
        <p class="upts-department-name">Управление подготовки территории строительства</p>
      </header>
      <div v-if="!['library','references'].includes(section)" class="upts-filters"><div class="upts-filter-heading"><strong>Фильтр</strong><button type="button" :disabled="!(selectedContractId || selectedId || employeeId || search || documentType || objectStatus || archived)" title="Очистить все параметры фильтра" @click="clearFilters"><Icon name="lucide:filter-x" /> Очистить</button></div>
        <div class="upts-picker-field"><span>Объект</span><ObjectPicker v-model="selectedContractId" :items="allContracts" remote :archived="archived" label="Объект" /></div>
        <label>Статус<select v-model="objectStatus"><option value="">Все статусы</option><option v-for="(label,key) in OBJECT_STATUSES" :key="key" :value="key">{{ label }}</option></select></label>
        <label>Документы<select v-model="documentType" @focus="loadDocumentTypes"><option value="">Все документы</option><option v-for="t in documentTypes" :key="t" :value="t">{{ t }}</option></select></label>
        <label v-if="section==='projects'">Проект Space<select v-model="selectedId"><option :value="null">Все проекты</option><option v-for="p in data.projects" :key="p.id" :value="p.id">{{ p.name }}</option></select></label>
        <label
          >Исполнитель<select v-model="employeeId" @focus="loadPeople">
            <option :value="null">Все сотрудники</option>
            <option v-for="u in people" :key="u.id" :value="u.id">
              {{ workUserName(u) }}
            </option>
          </select></label
        ><label class="upts-search"
          >Поиск<input
            v-model="search"
            type="search"
            maxlength="200"
            placeholder="Объект, работа или сотрудник" /></label
        ><button :disabled="loading" aria-label="Обновить данные" @click="load">
          <Icon name="lucide:refresh-cw" /></button
        ><label class="work-check"
          ><input v-model="archived" type="checkbox" />Архив</label
        >
      </div>
      <p v-if="error || saveError" class="work-error" role="alert">
        {{ error || saveError }}
      </p>
      <p v-if="loading" role="status" class="upts-notice">
        Загружаем объекты и задачи…
      </p>
      <p v-if="(employeeId || search) && !['library','references'].includes(section)" class="upts-notice">
        Задачи и показатели отфильтрованы{{
          employeeId ? ' по основному исполнителю' : ''
        }}{{ search ? ' по поисковому запросу' : '' }}. Объекты отбираются по связанным задачам и реквизитам; участки и сооружения показываются на уровне рабочей области.
      </p>
      <template v-if="!loading && !error && context">
        <div v-if="project && !['library','references'].includes(section)" class="upts-project-strip">
          <strong v-if="contract" class="upts-contract-heading" :style="{'--contract-color':contract.color || uptsContractColor(contract.id)}">Объект {{ contract.number }} · {{ contract.name }}</strong>
          <span v-if="project.upts.isDemo" class="upts-badge amber"
            >Демонстрационные данные</span
          >
          <span v-if="!contract" :class="['upts-badge', statusClass(project.upts.status)]">{{
            UPTS_STATUSES[project.upts.status]
          }}</span
          ><span><b>Владелец:</b> {{ workUserName(project.owner) }}</span
          ><span
            ><b>Срок:</b>
            {{ formatWorkDate(contract ? contract.dueDate : project.dueDate) || 'не задан' }}</span
          ><span v-if="project.archivedAt">Архив · только чтение</span>
          <div class="work-actions">
            <button v-if="canManage" @click="editProject(project)">
              Настройки доступа</button
            ><button v-if="contract && canManage" @click="editContract(contract)">Редактировать объект</button><button v-if="contract && canManage" @click="contractWorks=true">Добавить работы</button><button @click="section = 'team'">Команда</button
            ><button @click="section = 'files'">Документы</button
            ><NuxtLink :to="`/projects?projectId=${project.id}`"
              >Открыть в Space ↗</NuxtLink
            >
          </div>
        </div>
        <nav
          v-if="project && !['library','references'].includes(section)"
          class="upts-project-tabs"
          aria-label="Рабочая область объекта"
        >
          <button
            v-for="n in [
              ...nav.filter(
                (n) => n.key !== 'projects' && n.key !== 'employees' && n.key !== 'library' && n.key !== 'references',
              ),
              { key: 'files', label: 'Документы' },
              { key: 'team', label: 'Команда' },
            ]"
            :key="n.key"
            :aria-pressed="section === n.key"
            @click="section = n.key"
          >
            {{ n.label }}
          </button>
        </nav>
        <template v-if="section === 'overview'">
          <div class="upts-dashboard">
            <div class="upts-dashboard-main">
              <section v-if="contract" class="upts-object-summary">
                <ObjectCard @task="editTask({id:$event})" :fields="tileFields.fields.value" :object="contract" :new-assignment="assignments.contractIds.value.has(contract.id)" @view="overviewId=contract.id" @remove="deletingObject=contract" :owner="contract.project.owner" :count="contractStats(contract).total" :can-delete="!!contract.project.canDeleteObjects && !contract.project.archivedAt" :can-create="contract.project.canCreateTask" :can-manage="canManage" @open="canManage ? editContract(contract) : section='tasks'" @edit="editContract(contract)" @works="section='tasks'" @add="contractWorks=true" @files="showFiles(contract.project,contract.id)" />
              </section>
              <section v-else-if="project" class="upts-panel">
                <div class="upts-panel-head">
                  <h2>Рабочая область Space</h2>
                  <span class="work-muted">{{
                    project.department?.name ||
                    project.group?.name ||
                    (project.scope === 'PRIVATE'
                      ? 'Личный доступ'
                      : 'Команда проекта')
                  }}</span>
                </div>
                <p class="upts-description">
                  {{ project.description || 'Цель проекта пока не описана.' }}
                </p>
                <dl class="upts-facts">
                  <div>
                    <dt>Основание</dt>
                    <dd>{{ project.upts.basis || 'Не указано' }}</dd>
                  </div>
                  <div>
                    <dt>Инициатор</dt>
                    <dd>{{ project.upts.initiator || 'Не указан' }}</dd>
                  </div>
                  <div>
                    <dt>Поступило</dt>
                    <dd>
                      {{ formatWorkDate(project.upts.receivedDate) || '—' }}
                    </dd>
                  </div>
                  <div>
                    <dt>Начало</dt>
                    <dd>{{ formatWorkDate(project.startDate) || '—' }}</dd>
                  </div>
                </dl>
                <p v-if="project.upts.completionNote">
                  <b>Результат:</b> {{ project.upts.completionNote }}
                </p>
              </section>
              <section v-else class="upts-panel">
                <div class="upts-panel-head"><h2>Реестр объектов</h2><button @click="section='contracts'">Все объекты →</button></div>
                <div v-if="contractRows.length" class="upts-object-cards"><ObjectCard @task="editTask({id:$event})" :fields="tileFields.fields.value" v-for="c in contractRows.slice(0,6)" :key="c.id" :object="c" :new-assignment="assignments.contractIds.value.has(c.id)" @view="overviewId=c.id" @remove="deletingObject=c" :owner="c.project.owner" :count="contractStats(c).total" :can-delete="!!c.project.canDeleteObjects && !c.project.archivedAt" :can-create="c.project.canCreateTask" :can-manage="c.project.canManage && !c.project.archivedAt" @open="openContract(c)" @edit="editContract(c)" @works="openContract(c); section='tasks'" @add="openContract(c); contractWorks=true" @files="showFiles(c.project,c.id)" /></div>
                <p v-else class="work-empty">Объектов в выбранном срезе нет. Создайте объект кнопкой «+ Объект».</p>
                <p class="work-muted">Показатели объектов рассчитаны только по привязанным задачам. Старые задачи без привязки доступны во вкладке «Задачи» при выборе всех объектов.</p>
              </section>
              <section v-if="project" class="upts-panel">
                <div class="upts-panel-head">
                  <h2>Готовность участков и сооружений</h2>
                  <button @click="section = 'objects'">Открыть реестр →</button>
                </div>
                <p class="work-muted">
                  Независимые направления. Их состояние задаётся ответственными
                  вручную.
                </p>
                <div
                  v-for="(label, key) in UPTS_AXES"
                  :key="key"
                  class="upts-axis"
                >
                  <span>{{ label }}</span>
                  <progress v-if="data.screen" :value="data.screen.readiness?.[project.id]?.[key] || 0" :max="data.screen.readiness?.[project.id]?.total || 1" />
                  <div v-else class="upts-axis-segments">
                    <span
                      v-for="o in project.upts.objects"
                      :key="o.id"
                      :class="'state-' + o[key]"
                      :title="o.object.name + ': ' + UPTS_READINESS[o[key]]"
                    />
                  </div>
                  <b
                    >{{
                      data.screen ? (data.screen.readiness?.[project.id]?.[key] || 0) : project.upts.objects.filter((o) => o[key] === 'DONE')
                        .length
                    }}
                    / {{ project.upts.objects.length }}</b
                  >
                </div>
                <p v-if="data.screen ? !data.screen.readiness?.[project.id]?.total : !project.upts.objects.length" class="work-empty">
                  Добавьте первый объект проекта.
                </p>
                <div class="upts-legend">
                  <span v-for="(label, key) in UPTS_READINESS" :key="key"
                    ><i :class="'state-' + key" />{{ label }}</span
                  >
                </div>
              </section>
              <section class="upts-panel">
                <div class="upts-panel-head">
                  <h2>Работа команды</h2>
                  <button @click="section = 'employees'">
                    Загрузка сотрудников →
                  </button>
                </div>
                <div
                  v-for="row in employeeRows.slice(0, 5)"
                  :key="row.user.id"
                  class="upts-person-row"
                >
                  <span class="upts-avatar">{{ initials(row.user) }}</span
                  ><button
                    @click="
                      employeeId = row.user.id;
                      section = 'tasks';
                    "
                  >
                    {{ workUserName(row.user) }}</button
                  ><span>{{ row.active }} открыто</span
                  ><span :class="{ 'upts-danger': row.overdue }"
                    >{{ row.overdue }} просрочено</span
                  >
                </div>
                <p v-if="!employeeRows.length" class="work-empty">
                  Нет сотрудников в выбранном срезе.
                </p>
              </section>
            </div>
            <aside class="upts-dashboard-side">
              <section class="upts-panel upts-attention">
                <div class="upts-panel-head">
                  <h2>Требует внимания</h2>
                  <Icon name="lucide:circle-alert" />
                </div>
                <button
                  v-for="t in attention"
                  :key="t.id"
                  class="upts-attention-task"
                  @click="editTask(t)"
                >
                  <strong><WorkName :meta="t.uptsWorkMeta" emphasize>{{ t.title }}</WorkName></strong
                  ><small>{{ workTaskContext(t) }}</small>
                  <p>{{ t.blockedReason || 'Истёк крайний срок' }}</p>
                  <span
                    >{{ workUserName(t.assignee) }} ·
                    {{ formatWorkDate(t.dueDate) || 'Без срока' }}</span
                  >
                </button>
                <p v-if="!attention.length" class="work-empty">
                  Нет просроченных задач и отмеченных препятствий.
                </p>
              </section>
              <section class="upts-panel">
                <h2>Ближайшие сроки</h2>
                <button
                  v-for="t in nearest"
                  :key="t.id"
                  class="upts-deadline"
                  @click="editTask(t)"
                >
                  <time>{{ formatWorkDate(t.dueDate) }}</time
                  ><span><WorkName :meta="t.uptsWorkMeta" emphasize>{{ t.title }}</WorkName></span>
                </button>
                <p v-if="!nearest.length" class="work-empty">
                  Сроки ещё не назначены.
                </p>
              </section>
            </aside>
          </div>
        </template>
        <section v-else-if="section === 'projects'" class="upts-projects">
          <div class="upts-section-head">
            <h2>Связанные проекты Space</h2>
            <div class="work-actions">
              <button @click="editProject()">+ Проект Space</button><button @click="connect">Подключить проект Space</button
              ><button @click="demoConfirm = true">Создать демопроект</button>
            </div>
          </div>
          <div class="upts-project-board">
            <div
              v-for="(label, key) in UPTS_STATUSES"
              :key="key"
              class="upts-project-column"
            >
              <header :class="statusClass(key)">
                <strong>{{ label }}</strong
                ><span>{{
                  projects.filter((p) => p.upts.status === key).length
                }}</span>
              </header>
              <button
                v-for="p in projects.filter((p) => p.upts.status === key)"
                :key="p.id"
                class="upts-project-card"
                @click="openProject(p)"
              >
                <small>{{ UPTS_TYPES[p.upts.projectType] }}</small>
                <h3>{{ p.name }}</h3>
                <p>
                  {{ data.screen?.projectStats[p.id]?.objects ?? p.upts.objects.length }} участка ·
                  {{ data.screen?.projectStats[p.id]?.contracts ?? p.upts.contracts.length }} объектов
                </p>
                <span>{{ workUserName(p.owner) }}</span
                ><progress :value="projectStats(p).percent" max="100" />
                <footer>
                  <span
                    >{{ projectStats(p).done }}/{{
                      projectStats(p).total
                    }}
                    задач</span
                  ><span>{{ formatWorkDate(p.dueDate) || 'Без срока' }}</span>
                </footer>
              </button>
              <p
                v-if="!projects.some((p) => p.upts.status === key)"
                class="upts-column-empty"
              >
                Пока нет проектов
              </p>
            </div>
          </div>
        </section>
        <WorkLibrary v-else-if="section === 'library'" />
        <ReferenceLibrary v-else-if="section === 'references'" />
        <section v-else-if="section === 'tasks'" class="upts-panel">
          <div class="upts-section-head">
            <div class="work-view-switch">
              <button
                v-for="v in [
                  { key: 'board', label: 'Канбан' },
                  { key: 'list', label: 'Таблица' },
                  { key: 'timeline', label: 'План' },
                  { key: 'calendar', label: 'Календарь' },
                ]"
                :key="v.key"
                :aria-pressed="view === v.key"
                @click="view = v.key"
              >
                {{ v.label }}
              </button>
            </div>
            <div class="work-actions">
              <button v-if="canManage && contract" @click="contractWorks = true">
                Добавить работы</button
              ><button
                v-if="project?.canCreateTask"
                class="work-primary"
                @click="editTask()"
              >
                + Задача
              </button>
            </div>
          </div>
          <p v-if="!project" class="work-muted">
            Для добавления работ выберите объект.
          </p>
          <ObjectPagination v-if="data.screen" v-model="contractPage" v-model:page-size="contractPageSize" :total="data.screen.page.total" />
          <p v-if="data.screen && data.screen.page.total > tasks.length" class="work-muted">Канбан, таблица, план и календарь показывают текущую страницу задач. Итоговые показатели рассчитаны по всей выборке.</p>
          <Board :new-task-ids="assignments.taskIds.value"
            v-if="view === 'board'"
            :tasks="tasks"
            mode="status"
            :today="data.today"
            :busy="saving"
            @open="editTask"
            @move="move"
          /><Timeline
            v-else-if="view === 'timeline'"
            :tasks="tasks"
            :today="data.today"
            @open="editTask"
          /><Calendar
            v-else-if="view === 'calendar'"
            :tasks="tasks"
            :today="data.today"
            @open="editTask"
          />
          <div v-else class="work-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Задача / объект</th>
                  <th>Объект</th>
                  <th>Исполнитель</th>
                  <th>Состояние</th>
                  <th>Срок</th>
                  <th>Препятствие</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="t in tasks" :key="t.id" class="upts-colored-row" :class="{'upts-new-task-row':assignments.taskIds.value.has(t.id)}" :style="{'--contract-color':workTaskColor(t)}">
                  <td>
                    <button class="upts-link" @click="editTask(t)">
                      <WorkName :meta="t.uptsWorkMeta" emphasize>{{ t.title }}</WorkName></button
                    ><small>{{ workTaskContext(t) }}</small>
                  </td>
                  <td>
                    {{
                      data.projects
                        .find((p) => p.id === t.projectId)
                        ?.upts.objects.find((o) => o.id === t.uptsObjectId)
                        ?.object.name || 'Общая задача'
                    }}
                  </td>
                  <td>{{ workUserName(t.assignee) }}</td>
                  <td>
                    {{ WORK_STATUSES[t.status as keyof typeof WORK_STATUSES] }}
                  </td>
                  <td
                    :class="{
                      'upts-danger': taskSummary([t], data.today).overdue,
                    }"
                  >
                    {{ formatWorkDate(t.dueDate) || '—' }}
                  </td>
                  <td>{{ t.blockedReason || '—' }}</td>
                </tr>
              </tbody>
            </table>
            <p v-if="!tasks.length" class="work-empty">
              Задач в этом срезе нет.
            </p>
          </div>
          <p class="upts-footnote">
            Всего задач в срезе: {{ data.screen?.summary.total ?? tasks.length }}. На странице: {{ tasks.length }}. Доля выполненных задач не
            определяет готовность объекта.
          </p>
        </section>
        <section v-else-if="section === 'objects'" class="upts-panel">
          <ObjectPagination v-if="data.screen" v-model="contractPage" v-model:page-size="contractPageSize" :total="data.screen.page.total" />
          <div class="upts-section-head">
            <div>
              <h2>Участки и сооружения</h2>
              <p class="work-muted">
                Реальная недвижимость, связанная с карточками УПТС. Строка — участок или сооружение в рабочем проекте; с ней могут быть связаны несколько карточек УПТС. Готовность оценивается отдельно; «Не оценено» не означает, что работы не начинались. Демопроект здесь не показывается.
              </p>
            </div>
            <button v-if="canManage" class="work-primary" @click="editObject()">
              + Объект
            </button>
          </div>
          <div class="work-table-wrap">
            <table class="upts-objects-table">
              <thead>
                <tr>
                  <th>Участок / сооружение / проект</th><th>Карточки УПТС</th>
                  <th v-for="(label, key) in UPTS_AXES" :key="key">
                    {{ label }}
                  </th>
                  <th>Действие</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="o in objectRows" :key="o.id">
                  <td>
                    <strong>{{ o.object.name }}</strong
                    ><small>{{
                      o.object.cadastralNumber || 'Кадастровый номер не задан'
                    }}</small
                    ><small>{{ o.project.name }}</small>
                    <p v-if="o.note" class="upts-object-note">{{ o.note }}</p>
                  </td>
                  <td><button v-if="o.caseCount" class="upts-link" @click="assetLinkId=o.id">Карточки: {{ o.caseCount }}</button><span v-else class="work-muted">Нет привязки</span></td>
                  <td v-for="(_, key) in UPTS_AXES" :key="key">
                    <span :class="['upts-readiness', 'state-' + o[key]]">{{
                      UPTS_READINESS[o[key]]
                    }}</span>
                  </td>
                  <td>
                    <button
                      v-if="o.project.canManage && !o.project.archivedAt"
                      @click="
                        selectedId = o.project.id;
                        editObject(o);
                      "
                    >
                      Изменить</button
                    ><button v-else @click="openProject(o.project)">
                      Проект
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
            <p v-if="!objectRows.length" class="work-empty">
              По текущим фильтрам участков и сооружений нет. Фильтры статуса, документов и исполнителя относятся к связанным карточкам УПТС.
            </p>
          </div>
        </section>
        <section v-else-if="section === 'employees'" class="upts-panel">
          <div class="upts-section-head">
            <div>
              <h2>
                {{
                  employeeId
                    ? workUserName(people.find((p) => p.id === employeeId))
                    : 'Загрузка сотрудников'
                }}
              </h2>
              <p class="work-muted">
                Количество задач по основному исполнителю. Это не оценка
                трудозатрат.
              </p>
            </div>
          </div>
          <div class="work-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Сотрудник</th>
                  <th>Объектов с задачами</th>
                  <th>Открыто</th>
                  <th>Выполнено</th>
                  <th>Просрочено</th>
                  <th>С препятствием</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in employeeRows" :key="r.user.id">
                  <td>
                    <span class="upts-avatar">{{ initials(r.user) }}</span>
                    {{ workUserName(r.user) }}
                  </td>
                  <td>{{ r.projects }}</td>
                  <td>{{ r.active }}</td>
                  <td>{{ r.done }}</td>
                  <td :class="{ 'upts-danger': r.overdue }">{{ r.overdue }}</td>
                  <td>{{ r.blocked }}</td>
                  <td>
                    <button
                      @click="
                        employeeId = r.user.id;
                        section = 'tasks';
                      "
                    >
                      Задачи →
                    </button>
                  </td>
                </tr>
                <tr v-if="summary.unassigned">
                  <td>Без исполнителя</td>
                  <td>—</td>
                  <td>{{ summary.unassigned }}</td>
                  <td colspan="4">Назначьте ответственных в карточках задач</td>
                </tr>
              </tbody>
            </table>
            <p
              v-if="!employeeRows.length && !summary.unassigned"
              class="work-empty"
            >
              Нет данных для выбранного среза.
            </p>
          </div>
        </section>
        <section v-else-if="section === 'contracts'" class="upts-panel">
          <div class="upts-registry-toolbar"><h2>Объекты · {{ contractTotal }}</h2>
            <div class="work-view-switch" role="group" aria-label="Вид реестра объектов"><button type="button" :aria-pressed="registryView.mode.value==='cards'" @click="registryView.set('cards')"><Icon name="lucide:layout-grid"/> Плитки</button><button type="button" :aria-pressed="registryView.mode.value==='table'" @click="registryView.set('table')"><Icon name="lucide:table-2"/> Таблица</button></div>
            <button type="button" class="upts-registry-fields" @click="tileSettings=true"><Icon name="lucide:settings-2"/> Поля</button>
            <ObjectPagination v-if="contractRows.length" compact v-model="contractPage" v-model:page-size="contractPageSize" :total="contractTotal" />
          </div>
          <p v-if="tileFields.warning.value" role="status">{{tileFields.warning.value}}</p><TileFieldsEditor v-if="tileSettings" :fields="tileFields.fields.value" @close="tileSettings=false" @save="tileFields.save($event);tileSettings=false"/>
          <ObjectRegistryTable v-if="contractRows.length && registryView.mode.value==='table'" :objects="pagedContractRows" :fields="tileFields.fields.value" :new-assignments="assignments.contractIds.value" @view="overviewId=$event.id" @edit="editContract($event)" @remove="deletingObject=$event" @files="showFiles($event.project,$event.id)" @add="openContract($event);contractWorks=true" @task="editTask({id:$event})"/>
          <div v-else-if="contractRows.length" class="upts-object-cards"><ObjectCard @task="editTask({id:$event})" :fields="tileFields.fields.value" v-for="c in pagedContractRows" :key="c.id" :object="c" :new-assignment="assignments.contractIds.value.has(c.id)" @view="overviewId=c.id" @remove="deletingObject=c" :owner="c.project.owner" :count="contractStats(c).total" :can-delete="!!c.project.canDeleteObjects && !c.project.archivedAt" :can-create="c.project.canCreateTask" :can-manage="c.project.canManage && !c.project.archivedAt" @open="openContract(c)" @edit="editContract(c)" @works="openContract(c); section='tasks'" @add="openContract(c); contractWorks=true" @files="showFiles(c.project,c.id)" /></div><p v-else class="work-empty">{{ allContracts.length?'По заданным фильтрам объектов нет.':'Объектов пока нет.' }}</p>
          <ObjectPagination compact v-if="contractTotal>contractPageSize" v-model="contractPage" v-model:page-size="contractPageSize" :total="contractTotal" />
        </section>
        <section v-else-if="section === 'files' && project" class="upts-panel">
          <div class="upts-section-head">
            <h2>{{ contract ? 'Документы объекта' : 'Документы рабочей области' }}</h2>
            <div class="upts-picker-field"><span>Папка</span><ObjectPicker v-model="activeContract" :items="project.upts.contracts" label="Папка объекта" empty-label="Общие материалы проекта" /></div>

          </div>
          <ProjectFiles
            :key="project.id + ':' + activeContract"
            :project="project"
            :contract-id="activeContract || undefined"
            default-scope="SHARED"
          />
        </section>
        <section v-else-if="section === 'team' && project" class="upts-panel">
          <Members
            :project="project"
            :user-id="context.userId"
            @changed="load"
            @settings="editProject(project)"
          />
        </section>
        <div v-else class="work-empty">
          Выберите проект для открытия этого раздела.
        </div>
        <div v-if="!data.projects.length && !archived && !['library','references'].includes(section)" class="upts-onboarding">
          <Icon name="lucide:folder-plus" />
          <div>
            <h2>Первый объект УПТС</h2>
            <p>
              Создайте объект и выберите тип работ. Для знакомства с прежними проектами доступен учебный пример.
            </p>
          </div>
          <div class="work-actions">
            <button @click="connect">Подключить из Space</button
            ><button class="work-primary" @click="demoConfirm = true">
              Создать демопроект
            </button>
          </div>
        </div>
        <footer class="upts-footer">
          <span>Space / УПТС · Пробная версия</span
          ><span
            >Срез на {{ formatWorkDate(data.today) }} · Только доступные вам
            данные</span
          >
        </footer>
      </template>
    </main>
    <ProjectEditor
      v-if="projectEditor && context"
      :project="editingProject"
      :context="context"
      upts-mode
      @close="projectEditor = false"
      @saved="projectSaved"
    />
    <TaskEditor
      ref="taskEditorRef"
      :modal="!!overviewId||reportBuilder"
      v-if="taskEditor && context"
      :key="editingTask?.id || 'new'"
      :task="editingTask"
      :projects="data.projects"
      :project="taskProject || project"
      :context="context"
      :upts-contract-id="selectedContractId"
      @close="taskEditor = false"
      @saved="saveWorkAndRefresh"
      @changed="load();overviewRef?.refresh()"
      @create-project="editProject()"
    />
    <ObjectEditor
      v-if="objectEditor && project"
      :project-id="project.id"
      :link="editingObject"
      @close="objectEditor = false"
      @saved="
        objectEditor = false;
        load();
      "
    />
    <ObjectOverview ref="overviewRef" v-if="overviewId" :contract-id="overviewId" :new-task-ids="assignments.taskIds.value" @close="overviewId=null" @changed="load" @work="editTask($event)" @edit="editFromOverview" @files="(p,id)=>{overviewId=null;showFiles(p,id)}" />
    <Modal v-if="deletingObject" title="Удаление объекта" @close="!deleteBusy&&(deletingObject=null)"><p>Удалить объект «{{ deletingObject.number }}» вместе с его работами и документами из действующего реестра? Данные останутся в базе для восстановления администратором.</p><p v-if="deleteError" class="work-error" role="alert">{{ deleteError }}</p><div class="work-actions"><button :disabled="deleteBusy" @click="removeObject">Удалить объект</button><button :disabled="deleteBusy" @click="deletingObject=null">Отмена</button></div></Modal>
    <AssetCases v-if="assetLinkId" :link-id="assetLinkId" @close="assetLinkId=null" @open="overviewId=$event;assetLinkId=null" />
    <ContractEditor v-if="contractEditor" :tasks="data.tasks" :project-id="project?.id" :projects="data.projects" :contract="editingContract" :return-to-overview="!!returnOverviewId" @close="closeContractEditor" @saved="saveContractAndReturn" />
    <ContractWorks v-if="contractWorks && contract" :contract="contract" @close="contractWorks=false" @saved="contractWorks=false; load()" />
    <TemplateEditor
      v-if="templateEditor && project"
      :project="project"
      @close="templateEditor = false"
      @saved="
        templateEditor = false;
        load();
      "
    />
    <Modal
      v-if="demoConfirm"
      title="Демонстрационный проект УПТС"
      @close="demoConfirm = false"
      ><div class="work-form">
        <p>
          Будет создан личный учебный проект с тремя условными объектами,
          девятью задачами и одним объектом. Он появится и в «Задачах и
          проектах» Space.
        </p>
        <p>
          Данные сохраняются на сервере. Файлы-примеры не создаются. Для
          совместной демонстрации измените видимость и добавьте команду в
          настройках проекта.
        </p>
        <p v-if="saveError" class="work-error">{{ saveError }}</p>
        <button class="work-primary" :disabled="saving" @click="demo">
          {{ saving ? 'Создаём…' : 'Создать учебный проект' }}
        </button>
      </div></Modal
    >
    <Modal
      v-if="connectModal"
      title="Подключить существующий проект Space"
      @close="connectModal = false"
      ><div class="work-form">
        <p>
          Выберите доступный вам проект, которым вы управляете. Его задачи,
          команда и документы сохранятся.
        </p>
        <label
          >Проект<select v-model="connectId">
            <option :value="null">Выберите проект</option>
            <option v-for="p in available" :key="p.id" :value="p.id">
              {{ p.name }}
            </option>
          </select></label
        >
        <p v-if="!available.length">
          Доступных для подключения проектов пока нет.
        </p>
        <button
          class="work-primary"
          :disabled="!connectId"
          @click="connectChosen"
        >
          Заполнить сведения УПТС
        </button>
      </div></Modal
    >
    <ReportBuilder v-if="reportBuilder" :initial-job-id="initialReportId" :filters="exportFilters" @close="reportBuilder=false" @object="overviewId=$event" @work="editTask($event)" />
    <DocumentExport v-if="documentExport" :filters="exportFilters" @close="documentExport=false" />
    <EventJournal v-if="eventJournal" @close="eventJournal=false" />
  </section>
</template>
<style src="~/assets/css/work.css"></style>
<style src="~/assets/css/upts.css"></style>

<style scoped>.upts-new-task-row{box-shadow:inset 3px 0 #3b82f6;background:color-mix(in srgb,#3b82f6 10%,var(--work-panel))}.upts-picker-field{display:flex;flex-direction:column;gap:4px;min-width:0;flex:1;font-size:12px;color:var(--work-muted)}.upts-filters .upts-picker-field{min-width:220px}.upts-heading-row{display:grid;grid-template-columns:minmax(220px,1fr) auto minmax(165px,1fr);align-items:center;gap:12px}.upts-heading-row h1{font-size:20px}.upts-heading-row button{display:flex;gap:6px;align-items:center}.upts-events-button{justify-self:end}.upts-header-metrics{display:flex;gap:10px;align-items:center;justify-content:center;background:transparent}.upts-header-metrics article{padding:0 7px;text-align:center;border:0;border-right:1px solid var(--work-line);box-shadow:none;background:transparent}.upts-header-metrics article:last-child{border:0}.upts-header-metrics span{display:block;font-size:10px;line-height:1.15;color:var(--work-muted);white-space:nowrap}.upts-header-metrics strong{display:block;font-size:20px;line-height:1.2;font-weight:700}.upts-header-metrics small{font-size:12px;font-weight:500;color:var(--work-muted)}.upts-filter-heading{flex-basis:100%;display:flex;align-items:center;justify-content:space-between;gap:10px}.upts-filter-heading strong{font-size:13px}.upts-filter-heading button{display:inline-flex;align-items:center;gap:5px;font-size:12px;padding:4px 8px}.upts-filters{padding-top:7px;gap:6px}
@media(max-width:1200px){.upts-heading-row{grid-template-columns:minmax(0,1fr) auto}.upts-header-metrics{grid-column:1/-1;grid-row:2}.upts-events-button{grid-column:2;grid-row:1}}@media(max-width:600px){.upts-heading-row h1{font-size:17px}.upts-header-metrics{gap:2px;flex-wrap:wrap}.upts-header-metrics article{padding:0 4px}.upts-header-metrics span{font-size:9px}.upts-header-metrics strong{font-size:17px}.upts-events-button{font-size:11px}}.upts-object-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,250px),250px));gap:12px;align-items:start;margin-top:12px}.upts-object-summary{min-width:0}
.upts-registry-toolbar{display:flex;align-items:center;gap:10px;min-width:0}.upts-registry-toolbar h2{font-size:14px;margin:0;white-space:nowrap;flex:none}.upts-registry-toolbar .work-view-switch{display:flex;gap:4px;margin:0;padding:0;flex:none}.upts-registry-toolbar .work-view-switch button,.upts-registry-toolbar .upts-registry-fields{height:30px;min-height:30px;padding:4px 8px;font-size:12px;white-space:nowrap}.upts-registry-toolbar :deep(.upts-object-pagination){margin-left:auto}
@media(max-width:1100px){.upts-registry-toolbar{flex-wrap:wrap}.upts-registry-toolbar :deep(.upts-object-pagination){flex:1 1 100%;margin-left:0}}
</style>
