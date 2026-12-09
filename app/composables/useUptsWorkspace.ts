import { ref, shallowRef, computed, onMounted, onBeforeUnmount, watch } from 'vue';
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
import { taskSummary, filterUpts } from '~~/shared/utils/upts';
import {pageWindow} from '~~/shared/utils/upts-pagination';
import { formatWorkDate, portalToday } from '~~/shared/utils/work-board';
import type TaskEditor from '~/components/work/TaskEditor.vue';

export function useUptsWorkspace() {
  const route = useRoute();
  const context = ref<WorkContext | null>(null),
    data = shallowRef<UptsSnapshot>({ projects: [], tasks: [], today: portalToday() });
  const loading = ref(true),
    error = ref(''),
    exporting = ref(false),
    section = ref(route.query.contractId||route.query.projectId?'overview':'contracts'),
    view = ref('board');
  const selectedContractId = ref<number | null>(Number(route.query.contractId) || null);
  const allContracts = computed(() => data.value.projects.flatMap(p => p.upts.contracts.map(c=>({...c,project:p}))));
  const contract = computed(() => allContracts.value.find(c=>c.id===selectedContractId.value)||null);
  const selectedId = ref<number | null>(Number(route.query.projectId) || null),
    employeeId = ref<number | null>(null),
    search = ref(''),
    documentType = ref(''),
    objectStatus = ref(''),
    archived = ref(false);
  const project = computed(
    () => data.value.projects.find((p) => p.id === selectedId.value) || null,
  );
  const filtered = computed(() =>
    data.value.registry||data.value.screen?data.value:filterUpts(data.value, {
      projectId: selectedId.value,
      contractId: selectedContractId.value,
      employeeId: employeeId.value,
      q: search.value,
      documentType:documentType.value,
      objectStatus:objectStatus.value,
    }),
  );
  const summary = computed(() =>
    data.value.screen?.summary??taskSummary(filtered.value.tasks, data.value.today),
  );
  const projects = computed(() => filtered.value.projects),
    tasks = computed(() => filtered.value.tasks);
  const canManage = computed(
    () => !!project.value?.canManage && !project.value.archivedAt,
  );
  const directoryPeople=ref<WorkUser[]>([]),registryDocumentTypes=ref<string[]>([]);
  let documentOptionsBusy=false,peopleBusy=false;
  async function loadDocumentTypes(){if(documentOptionsBusy)return;documentOptionsBusy=true;const archive=archived.value;try{const r=await $fetch<{documentTypes:string[]}>('/api/upts/registry-options',{query:{archived:archive?'1':'0'}});if(archive===archived.value)registryDocumentTypes.value=r.documentTypes;}catch(e:any){error.value=e.data?.message||'Не удалось загрузить типы документов.';}finally{documentOptionsBusy=false;}}

  async function loadPeople(){if(peopleBusy)return;peopleBusy=true;try{directoryPeople.value=await $fetch<WorkUser[]>('/api/upts/people');}catch(e:any){error.value=e.data?.message||'Не удалось загрузить список исполнителей.';}finally{peopleBusy=false;}}
  const people = computed(() => {
    const map = new Map<number, WorkUser>();
    for (const p of data.value.projects) {
      map.set(p.owner.id, p.owner);
      for (const m of p.members) map.set(m.user.id, m.user);
    }
    for (const t of data.value.tasks)
      if (t.assignee) map.set(t.assignee.id, t.assignee);
    for(const u of directoryPeople.value)map.set(u.id,u);
    return [...map.values()].sort((a, b) =>
      workUserName(a).localeCompare(workUserName(b), 'ru'),
    );
  });
  const employeeRows = computed(() => {
    if(data.value.screen)return data.value.screen.employees;
    const users = new Map<number, WorkUser>();
    for (const p of projects.value) {
      users.set(p.owner.id, p.owner);
      for (const m of p.members) users.set(m.userId, m.user);
    }
    for (const t of tasks.value)
      if (t.assignee) users.set(t.assignee.id, t.assignee);
    return [...users.values()]
      .filter((u) => !employeeId.value || u.id === employeeId.value)
      .map((user) => {
        const list = tasks.value.filter((t) => t.assigneeId === user.id);
        return {
          user,
          ...taskSummary(list, data.value.today),
          projects: new Set(list.map((t) => t.uptsContractId).filter(Boolean)).size,
        };
      })
      .sort((a, b) => b.overdue - a.overdue || b.active - a.active);
  });
  const attention = computed(() =>
    data.value.screen?data.value.screen.attentionIds.flatMap(id=>tasks.value.find(t=>t.id===id)?[tasks.value.find(t=>t.id===id)!]:[]):tasks.value
      .filter(
        (t) =>
          t.status !== 'DONE' &&
          (t.blockedReason ||
            (t.dueDate && t.dueDate.slice(0, 10) < data.value.today)),
      )
      .slice(0, 6),
  );
  const nearest = computed(() =>
    data.value.screen?data.value.screen.nearestIds.flatMap(id=>tasks.value.find(t=>t.id===id)?[tasks.value.find(t=>t.id===id)!]:[]):tasks.value
      .filter((t) => t.status !== 'DONE' && t.dueDate)
      .slice()
      .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))
      .slice(0, 5),
  );
  const objectRows = computed(() =>
    projects.value.flatMap((p) =>
      p.upts.objects.map((o) => ({ ...o, project: p })),
    ),
  );
  const contractRows = computed(() => {
    const rows=projects.value.flatMap(p=>p.upts.contracts.map(c=>({...c,project:p})));
    const order=new Map((data.value.registry?.ids??data.value.screen?.objectIds)?.map((id,i)=>[id,i])||[]);
    return (data.value.registry||data.value.screen?.objectIds)?rows.sort((a,b)=>(order.get(a.id)||0)-(order.get(b.id)||0)):rows;
  });
  const contractPage=ref(1),contractPageSize=ref(15);
  const contractTotal=computed(()=>data.value.registry?.total??data.value.screen?.objectTotal??contractRows.value.length);
  const contractWindow=computed(()=>pageWindow(contractTotal.value,contractPage.value,contractPageSize.value));
  const pagedContractRows=computed(()=>data.value.registry?contractRows.value:contractRows.value.slice(contractWindow.value.start,contractWindow.value.end));
  watch([section,selectedContractId,selectedId,employeeId,search,documentType,objectStatus,archived,contractPageSize],()=>{contractPage.value=1;},{flush:'sync'});
  const nav = [
    { key: 'overview', label: 'Обзор', icon: 'lucide:layout-dashboard' },
    { key: 'contracts', label: 'Объекты', icon: 'lucide:files' },
    { key: 'references', label: 'Справочники', icon: 'lucide:book-open' },
    { key: 'library', label: 'Библиотека работ', icon: 'lucide:library' },
    { key: 'tasks', label: 'Задачи', icon: 'lucide:columns-3' },
    { key: 'objects', label: 'Участки и сооружения', icon: 'lucide:map-pinned' },
    { key: 'employees', label: 'Загрузка сотрудников', icon: 'lucide:users' },
    { key: 'projects', label: 'Проекты Space', icon: 'lucide:folders' },
  ];
  const projectEditor = ref(false),
    editingProject = ref<WorkProjectDTO | null>(null),
    taskEditor = ref(false),
    editingTask = ref<WorkTaskDTO | null>(null),
    taskProject = ref<WorkProjectDTO | null>(null),
    objectEditor = ref(false),
    editingObject = ref<UptsObjectLink | null>(null),
    contractEditor = ref(false),
    editingContract = ref<UptsContractDTO | null>(null),
    templateEditor = ref(false),
    demoConfirm = ref(false),
    connectModal = ref(false),
    available = ref<WorkProjectDTO[]>([]),
    connectId = ref<number | null>(null),
    activeContract = ref<number | null>(null);
  const taskEditorRef = ref<InstanceType<typeof TaskEditor> | null>(null);
  const { send, error: saveError, saving } = useWorkApi();
  let alive = true,
    serial = 0;
  const demoKey = ref('');
  let dayTimer: ReturnType<typeof setInterval> | undefined;
  let reloadTimer:ReturnType<typeof setTimeout>|undefined;
  let requestController:AbortController|undefined;
  let applyingPage=false;
  async function load() {
    if(['library','references'].includes(section.value))return;
    clearTimeout(reloadTimer);
    requestController?.abort();
    const controller=new AbortController();requestController=controller;
    const n = ++serial;
    loading.value = true;
    error.value = '';
    try {
      const [c, s] = await Promise.all([
        context.value?Promise.resolve(context.value):$fetch<WorkContext>('/api/work/context',{signal:controller.signal}),
        $fetch<UptsSnapshot>(section.value==='contracts'?'/api/upts/registry':'/api/upts', {
          signal:controller.signal,
          query: { section:section.value,archived: archived.value ? '1' : '0',projectId:selectedId.value||undefined,contractId:selectedContractId.value||undefined,employeeId:employeeId.value||undefined,q:search.value,documentType:documentType.value,objectStatus:objectStatus.value,page:contractPage.value,pageSize:contractPageSize.value },
        }),
      ]);
      if (alive && n === serial) {
        context.value = c;
        data.value = s;
        applyingPage=true;
        if(s.registry)contractPage.value=s.registry.page;
        if(s.screen)contractPage.value=s.screen.page.page;
        if(contract.value){selectedId.value=contract.value.projectId;activeContract.value=contract.value.id;}
        applyingPage=false;
      }
    } catch (e: any) {
      if (alive && n === serial && !controller.signal.aborted) {
        error.value =
          e.data?.message ||
          'Не удалось открыть УПТС. Проверьте подключение и применение миграции.';
        data.value = { projects: [], tasks: [], today: portalToday() };
        if (Number(e?.statusCode || e?.response?.status) === 403) await navigateTo('/access-denied', { replace: true });
      }
    } finally {
      if (alive && n === serial) loading.value = false;
    }
  }
  onMounted(() => {
    demoKey.value = crypto.randomUUID();
    load();
    dayTimer = setInterval(() => {
      const today=portalToday();
      if(data.value.today!==today)data.value={...data.value,today};
    }, 60000);
  });
  onBeforeUnmount(() => {
    alive = false;
    serial++;
    clearInterval(dayTimer);clearTimeout(reloadTimer);requestController?.abort();
  });
  watch(archived, () => {
    registryDocumentTypes.value=[];
    selectedId.value = null;
    activeContract.value = null;
  });
  watch(selectedId, () => {
    if(contract.value && selectedId.value !== contract.value.projectId) selectedContractId.value=null;
    activeContract.value = null;
  }, {flush:'sync'});
  watch(selectedContractId, id=>{const c=allContracts.value.find(c=>c.id===id);if(c) selectedId.value=c.projectId;else selectedId.value=null;activeContract.value=id;}, {flush:'sync'});
  watch([section,selectedId,selectedContractId,employeeId,search,documentType,objectStatus,archived,contractPage,contractPageSize],()=>{
    if(applyingPage)return;
    // Invalidate old responses immediately, before the debounce fires.
    serial++;requestController?.abort();clearTimeout(reloadTimer);
    if(['library','references'].includes(section.value)){loading.value=false;return;}
    reloadTimer=setTimeout(()=>{void load();},250);
  },{flush:'sync'});
  function openContract(c: UptsContractDTO) { selectedContractId.value=c.id; section.value='overview'; }
  const contractSummaries=computed(()=>{
    const groups=new Map<number,WorkTaskDTO[]>();
    for(const task of tasks.value){if(task.uptsContractId){const list=groups.get(task.uptsContractId)||[];list.push(task);groups.set(task.uptsContractId,list);}}
    return new Map([...groups].map(([id,rows])=>[id,taskSummary(rows,data.value.today)]));
  });
  const emptyContractSummary=computed(()=>taskSummary([],data.value.today));
  function contractStats(c: UptsContractDTO) { if(data.value.screen&&c.workProgress)return {...emptyContractSummary.value,total:c.workProgress.total};return contractSummaries.value.get(c.id)||emptyContractSummary.value; }
  async function contractSaved(c: UptsContractDTO) { contractEditor.value=false;await load();openContract(c); }

  function openProject(p: UptsProjectDTO) {
    selectedContractId.value=null;
    selectedId.value = p.id;
    section.value = 'overview';
  }
  function editProject(p: WorkProjectDTO | null = null) {
    editingProject.value = p;
    projectEditor.value = true;
  }
  async function projectSaved(p: WorkProjectDTO) {
    projectEditor.value = false;
    await load();
    if (taskEditor.value) {
      taskEditorRef.value?.useProject(p);
    } else {
      selectedId.value = p.id;
      section.value = 'overview';
    }
  }
  let taskRequest=0;
  async function editTask(t?: Pick<WorkTaskDTO,'id'>) {
    const request=++taskRequest;
    error.value='';
    try {
      const detail=t ? await $fetch<WorkTaskDTO>('/api/work/tasks/' + t.id) : null;
      const parent=detail?.projectId
        ? data.value.projects.find(p=>p.id===detail.projectId) || await $fetch<WorkProjectDTO>('/api/work/projects/'+detail.projectId)
        : project.value;
      if(request!==taskRequest)return;
      taskProject.value=parent;
      editingTask.value=detail;
      taskEditor.value = true;
    } catch (e: any) {
      if(request===taskRequest)error.value = e.data?.message || 'Не удалось открыть задачу.';
    }
  }
  async function taskSaved() {
    taskEditor.value = false;
    await load();
  }
  async function move(t: WorkTaskDTO, patch: Record<string, unknown>) {
    if (
      await send('/api/work/tasks/' + t.id, 'PATCH', {
        version: t.version,
        ...patch,
      })
    )
      await load();
  }
  async function demo() {
    const r = await send<{ id: number }>('/api/upts/demo', 'POST', {
      clientKey: demoKey.value,
    });
    if (r) {
      demoConfirm.value = false;
      archived.value = false;
      await load();
      selectedId.value = r.id;
      section.value = 'overview';
      demoKey.value = crypto.randomUUID();
    }
  }
  async function connect() {
    connectModal.value = true;
    error.value = '';
    available.value = [];
    connectId.value = null;
    try {
      let page = 1,
        total = 0;
      do {
        const r = await $fetch<{ items: WorkProjectDTO[]; total: number }>(
          '/api/work/projects',
          { query: { page } },
        );
        available.value.push(
          ...r.items.filter(
            (p) =>
              p.canManage && !data.value.projects.some((u) => u.id === p.id),
          ),
        );
        total = r.total;
        page++;
      } while ((page - 1) * 100 < total);
    } catch (e: any) {
      error.value = e.data?.message || 'Не удалось загрузить проекты.';
      connectModal.value = false;
    }
  }
  function connectChosen() {
    const p = available.value.find((p) => p.id === connectId.value);
    if (p) {
      connectModal.value = false;
      editProject(p);
    }
  }
  function editObject(o: UptsObjectLink | null = null) {
    editingObject.value = o;
    objectEditor.value = true;
  }
  function editContract(c: UptsContractDTO | null = null) {
    editingContract.value = c;
    contractEditor.value = true;
  }
  function showFiles(p: UptsProjectDTO, contractId?: number) {
    selectedContractId.value = contractId || null;
    selectedId.value = p.id;
    activeContract.value = contractId || null;
    section.value = 'files';
  }
  async function exportExcel() {
    exporting.value = true;
    error.value = '';
    try {
      const blob = await $fetch<Blob>('/api/upts/export', {
        responseType: 'blob',
        query: {
          projectId: selectedId.value || undefined,
          contractId: selectedContractId.value || undefined,
          employeeId: employeeId.value || undefined,
          q: search.value,
      documentType:documentType.value,
      objectStatus:objectStatus.value,
          archived: archived.value ? '1' : '0',
        },
      });
      const url = URL.createObjectURL(blob),
        a = document.createElement('a');
      a.href = url;
      a.download = `Space-UPTS-${data.value.today}.xlsx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e: any) {
      error.value =
        e.data?.message ||
        'Не удалось сформировать Excel. Уточните фильтры или повторите запрос.';
    } finally {
      exporting.value = false;
    }
  }
  function clearFilters() {
    selectedContractId.value=null;
    selectedId.value = null;
    employeeId.value = null;
    search.value = '';
    documentType.value='';objectStatus.value='';
    archived.value=false;
  }
  function initials(u: WorkUser) {
    return workUserName(u)
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0])
      .join('');
  }
  function projectStats(p: UptsProjectDTO) {
    if(data.value.screen)return data.value.screen.projectStats[p.id]||taskSummary([],data.value.today);
    return taskSummary(
      tasks.value.filter((t) => t.projectId === p.id),
      data.value.today,
    );
  }
  const statusClass = (status: string) =>
    ({
      INTAKE: 'cyan',
      ACTIVE: 'blue',
      REVIEW: 'violet',
      HANDOVER: 'amber',
      DONE: 'green',
    })[status] || 'blue';

  return {
    documentType, objectStatus,
    selectedContractId, allContracts, contract, openContract, contractStats, contractSaved,
    context,
    data,
    loading,
    error,
    exporting,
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
    exportExcel,
    clearFilters,
    initials,
    projectStats,
    statusClass,
  };
}
