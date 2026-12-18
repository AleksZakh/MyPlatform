<script setup lang="ts">
import AccessStructureNav from '~/components/admin/AccessStructureNav.vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import DepartmentMemberPicker from '~/components/admin/DepartmentMemberPicker.vue'
import { useStructureAdmin } from '~/composables/useStructureAdmin'
import { formatStructureMemberName } from '~/utils/format-structure-member-name'

useSeoMeta({ title: 'Space — отделы и внутренние группы' })

const route = useRoute()
const router = useRouter()

const tab = computed<'departments' | 'groups'>({
  get: () => (route.query.tab === 'groups' ? 'groups' : 'departments'),
  set: value => { void router.replace({ query: { ...route.query, tab: value } }) },
})

// Use the actual workspace between the global header and footer. A percentage
// height can collapse when the Nuxt page frame has only a minimum height.
// Until the real height is available, the CSS keeps the page in normal flow.
const structureRoot = ref<HTMLElement | null>(null)
const groupsHeight = ref<number | null>(null)
let workspace: HTMLElement | null = null
let workspaceObserver: ResizeObserver | undefined

function measureGroupsHeight() {
  const root = structureRoot.value
  if (!root || !workspace || tab.value !== 'groups') return
  const mainBox = workspace.getBoundingClientRect()
  const rootBox = root.getBoundingClientRect()
  const top = Math.max(0, rootBox.top - mainBox.top + workspace.scrollTop - workspace.clientTop)
  const bottomPadding = Number.parseFloat(window.getComputedStyle(workspace).paddingBottom) || 0
  const available = Math.floor(workspace.clientHeight - top - bottomPadding)
  groupsHeight.value = available > 0 ? available : null
}

onMounted(() => {
  workspace = structureRoot.value?.closest<HTMLElement>('.main-content') ?? null
  if (workspace && typeof ResizeObserver !== 'undefined') {
    workspaceObserver = new ResizeObserver(measureGroupsHeight)
    workspaceObserver.observe(workspace)
  }
  window.addEventListener('resize', measureGroupsHeight)
  measureGroupsHeight()
})

watch(tab, value => {
  if (value === 'groups') {
    if (workspace) workspace.scrollTop = 0
    measureGroupsHeight()
  } else {
    groupsHeight.value = null
  }
}, { flush: 'post' })

onBeforeUnmount(() => {
  workspaceObserver?.disconnect()
  window.removeEventListener('resize', measureGroupsHeight)
})

const {
  busy,
  error,
  notice,
  departments,
  spaceDepartments,
  directoryName,
  departmentId,
  plan,
  cacheDate,
  withoutDepartment,
  groups,
  groupSearch,
  groupsMore,
  groupId,
  name,
  active,
  members,
  domains,
  memberKind,
  memberSearch,
  candidates,
  membersMore,
  candidateWarning,
  addMany,
  batchProgress,
  groupDraftVersion,
  dirty,
  hasGroup,
  sync,
  newGroup,
  openGroup,
  saveGroup,
  add,
  activate,
  reloadDepartments,
} = useStructureAdmin()
</script>

<template>
  <div
    ref="structureRoot"
    class="structure-wrapper"
    :class="{
      'structure-wrapper--groups': tab === 'groups',
      'structure-wrapper--bounded': tab === 'groups' && groupsHeight !== null,
    }"
    :style="tab === 'groups' && groupsHeight !== null ? { '--space-groups-height': `${groupsHeight}px` } : undefined"
  >
    <AccessStructureNav />

    <div class="structure-page">
      <header class="structure-header">
        <div class="header-main">
          <NuxtLink class="back-link" to="/admin/users">← Администрирование пользователей</NuxtLink>
          <h1>Отделы и группы Space</h1>
        </div>

        <nav class="top-tabs" aria-label="Разделы структуры">
          <button :aria-pressed="tab === 'departments'" @click="tab = 'departments'">Отделы из AD</button>
          <button :aria-pressed="tab === 'groups'" @click="tab = 'groups'">Группы Space</button>
          <NuxtLink class="access-link" to="/admin/access">Назначение прав →</NuxtLink>
        </nav>
      </header>

      <p v-if="error" role="alert" class="error">{{ error }}</p>
      <p v-if="notice" role="status" class="notice">{{ notice }}</p>

      <section v-show="tab === 'departments'" class="section-card departments-section">
        <div class="section-title-row">
          <div>
            <h2>Отделы по полю department</h2>
            <p>Источник — кэш профилей AD. Перед применением проверьте переводы: они меняют наследуемые права сотрудников.</p>
          </div>
          <div class="department-meta">Кэш: {{ cacheDate || 'не загружен' }} · Без отдела: {{ withoutDepartment }}</div>
        </div>

        <div class="section-toolbar">
          <button :disabled="busy" @click="reloadDepartments">Обновить список из кэша</button>
        </div>

        <div class="selectors">
          <label>
            <span>Название из AD</span>
            <select v-model="directoryName" :disabled="busy">
              <option value="">Выберите отдел</option>
              <option v-for="d in departments" :key="d.directoryName" :value="d.directoryName">
                {{ d.directoryName }} ({{ d.usersCount }})
              </option>
            </select>
          </label>

          <label>
            <span>Подразделение Space</span>
            <select v-model="departmentId" :disabled="busy">
              <option :value="null">Использовать сопоставление / одноимённый отдел или создать</option>
              <option v-for="d in spaceDepartments" :key="d.id" :value="d.id">{{ d.name }}</option>
            </select>
          </label>
        </div>

        <div class="section-toolbar">
          <button :disabled="busy || !directoryName" @click="sync('preview')">Предпросмотр</button>
        </div>

        <div v-if="plan" class="preview">
          <div class="preview-header">
            <div>
              <h3>{{ plan.target.name }}</h3>
              <p>
                {{ plan.createsDepartment ? 'Будет создан новый отдел.' : 'Используется существующий отдел.' }}
                Связей к изменению: {{ plan.changes.length }} · Без изменений: {{ plan.unchanged }}
              </p>
            </div>
            <div class="preview-actions">
              <button class="primary" :disabled="busy || plan.applied" @click="sync('apply')">
                {{ plan.applied ? 'Применено' : 'Применить синхронизацию' }}
              </button>
              <NuxtLink v-if="plan.applied" to="/admin/access?kind=department">Назначить права отделу →</NuxtLink>
            </div>
          </div>

          <div class="scroll">
            <table>
              <thead>
                <tr>
                  <th>Сотрудник</th>
                  <th>Сейчас</th>
                  <th>После применения</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="item in plan.changes" :key="item.userId">
                  <td>{{ item.name }}</td>
                  <td>{{ item.beforeName || 'Без отдела' }}</td>
                  <td>{{ plan.target.name }}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <details v-if="plan.skipped.length">
            <summary>Пропущены: {{ plan.skipped.length }}</summary>
            <p v-for="(item, i) in plan.skipped" :key="i">{{ item.name }} — {{ item.reason }}</p>
          </details>
        </div>
      </section>

      <section v-show="tab === 'groups'" class="section-card groups-section">
        <div class="group-workspace">
          <aside class="workspace-card group-list-card">
            <div class="card-header sticky-head">
              <div>
                <h2>Внутренние группы</h2>
                <p>Создание, редактирование и выбор группы.</p>
              </div>
              <button :disabled="busy" @click="newGroup">Создать группу</button>
            </div>

            <label class="compact-label">
              <span>Поиск группы</span>
              <input v-model="groupSearch" maxlength="120" placeholder="Название группы" />
            </label>

            <div class="group-list-scroll thin-scrollbar">
              <ul class="group-list">
                <li v-for="g in groups" :key="g.id">
                  <button
                    class="group-pick"
                    :disabled="busy"
                    :aria-pressed="g.id === groupId"
                    @click="openGroup(g.id)"
                  >
                    <span>{{ g.name }}</span>
                    <small>{{ g.detail }}{{ g.isActive ? '' : ' · отключена' }}</small>
                  </button>
                </li>
              </ul>
            </div>

            <p v-if="groupsMore" class="footer-note">Уточните поиск: показаны первые 50 групп.</p>
          </aside>

          <div v-if="hasGroup" class="workspace-card picker-panel-card">
            <div class="card-header sticky-head">
              <div>
                <h2>Подбор сотрудников</h2>
                <p>Подберите новых участников группы из каталога Space и кэша AD.</p>
              </div>
            </div>

            <div class="picker-host">
              <DepartmentMemberPicker
                :target-name="name"
                :key="`${groupId ?? 'new'}:${groupDraftVersion}`"
                :members="members"
                :busy="busy"
                :progress="batchProgress"
                compact
                @add="addMany"
              />
            </div>
          </div>

          <div v-if="hasGroup" class="workspace-card group-editor-card">
            <div class="card-header sticky-head">
              <div>
                <h2>{{ groupId ? 'Состав группы' : 'Новая группа Space' }}</h2>
                <p>{{ groupId ? 'Редактирование состава и состояния группы.' : 'Создание новой внутренней группы Space.' }}</p>
              </div>
              <div class="card-actions-row">
                <span v-if="dirty" class="status-pill warning">Есть несохранённые изменения</span>
                <button class="primary" :disabled="busy || !name.trim() || (!!groupId && !dirty)" @click="saveGroup">
                  Сохранить группу и состав
                </button>
              </div>
            </div>

            <div class="group-form-compact">
              <label class="compact-label name-label">
                <span>Название</span>
                <input v-model="name" maxlength="255" :disabled="busy" />
              </label>

              <label class="compact-check">
                <input v-model="active" type="checkbox" :disabled="busy" />
                <span>Группа активна</span>
              </label>
            </div>

            <p class="helper-text">Отключённая группа сохраняет состав и назначения, но не даёт доступа.</p>

            <div class="editor-block editor-members-block">
              <div class="subheader-row">
                <h3>Пользователи ({{ members.length }})</h3>
                <NuxtLink v-if="groupId && !dirty" to="/admin/access?kind=spaceGroup">Назначить права группе Space →</NuxtLink>
              </div>

              <div class="table-scroll thin-scrollbar">
                <table class="group-members-table" aria-label="Состав группы">
                  <colgroup><col /><col class="member-state-col" /><col class="member-actions-col" /></colgroup>
                  <thead>
                    <tr>
                      <th>Сотрудник</th>
                      <th>Состояние</th>
                      <th>Действия</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="m in members" :key="m.id">
                      <td :title="[m.name, m.detail].filter(Boolean).join(' · ')">
                        {{ formatStructureMemberName(m.name) }}
                      </td>
                      <td :title="m.status === 'ACTIVE' ? 'Активен в Space' : m.status === 'BLOCKED' ? 'Заблокирован' : 'Вход не разрешён'">{{ m.status === 'ACTIVE' ? 'Активен в Space' : m.status === 'BLOCKED' ? 'Заблокирован' : 'Вход не разрешён' }}</td>
                      <td class="actions-cell">
                        <div class="member-actions">
                          <button
                            v-if="m.authType === 'DOMAIN' && ['PENDING_ACTIVATION', 'DISABLED'].includes(m.status || '')"
                            class="member-action member-action--activate"
                            :disabled="busy || dirty || !groupId"
                            :aria-label="`Активировать ${m.name}`"
                            :title="`Активировать ${m.name}`"
                            @click="activate(m)"
                          >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
                              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                              <circle cx="9" cy="7" r="4" />
                              <path d="m16 11 2 2 4-4" />
                            </svg>
                          </button>
                          <button
                            class="member-action member-action--remove"
                            :disabled="busy"
                            :aria-label="`Удалить ${m.name} из группы`"
                            :title="`Удалить ${m.name} из группы`"
                            @click="members = members.filter(x => x.id !== m.id)"
                          >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
                              <path d="M3 6h18M19 6l-1 14H6L5 6M9 6V3h6v3M10 10v6M14 10v6" />
                            </svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                    <tr v-if="!members.length">
                      <td colspan="3">Сотрудники пока не добавлены.</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <p v-if="dirty" class="footer-note">Для активации участников сначала сохраните состав группы.</p>
            </div>

            <div class="editor-block editor-domains-block">
              <div class="subheader-row">
                <h3>Группы AD ({{ domains.length }})</h3>
                <NuxtLink to="/admin/access?kind=domainGroup">Импортировать группу из AD →</NuxtLink>
              </div>

              <ul class="chips">
                <li v-for="m in domains" :key="m.id">
                  {{ m.name }}{{ m.isActive ? '' : ' (отключена)' }}
                  <button :disabled="busy" :aria-label="`Удалить ${m.name}`" @click="domains = domains.filter(x => x.id !== m.id)">×</button>
                </li>
              </ul>

              <p class="helper-text">Участники включённых групп AD наследуют права группы Space. Состав проверяется через AD; поимённая копия не создаётся.</p>

              <details class="ad-group-details" :open="memberKind === 'domainGroup'">
                <summary>Добавить группу безопасности AD</summary>
                <div class="ad-group-controls">
                  <button :disabled="busy" @click="memberKind = 'domainGroup'">Загрузить группы AD</button>
                  <label class="compact-label search-inline">
                    <span>Поиск группы AD</span>
                    <input v-model="memberSearch" :disabled="busy" maxlength="120" />
                  </label>
                </div>

                <ul v-if="memberKind === 'domainGroup'" class="candidates thin-scrollbar">
                  <li v-for="m in candidates" :key="m.id">
                    <span>{{ m.name }}</span>
                    <button :disabled="busy || domains.some(x => x.id === m.id)" @click="add(m)">Добавить</button>
                  </li>
                </ul>

                <p v-if="candidateWarning" class="footer-note">{{ candidateWarning }}</p>
                <p v-if="memberKind === 'domainGroup' && membersMore" class="footer-note">Уточните поиск: показаны первые 50 результатов.</p>
              </details>
            </div>
          </div>

          <div v-else class="workspace-card group-editor-card empty-state-card">
            <h2>Создайте группу или выберите существующую</h2>
            <p>После выбора группы справа откроются её состав, настройки и подбор сотрудников.</p>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.structure-wrapper {
  min-height: 100%;
  display: flex;
  flex-direction: column;
}

.structure-page {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-sizing: border-box;
  padding: 12px 16px;
  gap: 12px;
  background: var(--space-panel, #f5f7fb);
  color: var(--space-text, #172b4d);
  font-size: 13px;
}

.structure-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 10px 16px;
}

.header-main {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.back-link,
a {
  color: var(--space-accent, #2563b8);
}

h1 {
  font-size: 21px;
  line-height: 1.2;
  margin: 0;
}

h2 {
  font-size: 17px;
  line-height: 1.25;
  margin: 0;
}

h3 {
  font-size: 15px;
  line-height: 1.3;
  margin: 0;
}

p {
  line-height: 1.45;
  color: var(--space-muted, #52637a);
  margin: 0;
}

.top-tabs,
.section-toolbar,
.preview-actions,
.card-actions-row,
.subheader-row,
.ad-group-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.section-card,
.workspace-card {
  background: var(--space-panel, white);
  border: 1px solid var(--space-line, #dce4ed);
  border-radius: 10px;
}

.section-card {
  padding: 14px;
}

.groups-section {
  flex: 1 1 0;
  min-height: 0;
  padding: 8px;
  background: var(--group-divider, #e1e6eb);
  overflow: hidden;
}

button,
input,
select {
  font: inherit;
}

button {
  cursor: pointer;
  padding: 8px 12px;
  border: 1px solid var(--space-line, #bdcada);
  border-radius: 6px;
  background: var(--space-panel, white);
  color: var(--space-accent, #25486d);
}

button:disabled {
  opacity: 0.5;
  cursor: default;
}

button[aria-pressed=true],
.primary {
  background: #2563b8;
  color: white;
}

label {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.compact-label {
  margin: 0;
}

input,
select {
  padding: 9px;
  border: 1px solid var(--space-line, #bdcada);
  border-radius: 6px;
  min-width: 0;
  box-sizing: border-box;
  max-width: 100%;
  background: var(--space-panel, #fff);
  color: var(--space-text, #172b4d);
}

.selectors {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.section-title-row,
.preview-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px 16px;
}

.department-meta {
  white-space: nowrap;
}

.preview {
  margin-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.group-workspace {
  height: 100%;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(180px, .19fr) minmax(0, .46fr) minmax(0, .35fr);
  grid-template-rows: minmax(0, 1fr);
  gap: 10px;
}

.workspace-card {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px 12px;
  padding: 12px 14px 10px;
  border-bottom: 1px solid var(--space-line, #e6edf5);
  background: var(--space-panel, #fff);
}

.sticky-head {
  position: sticky;
  top: 0;
  z-index: 2;
}

.group-list-card,
.group-editor-card,
.picker-panel-card {
  height: 100%;
  box-sizing: border-box;
}

.group-list-card {
  padding: 0;
}

.group-list-card .compact-label {
  padding: 10px 14px;
  border-bottom: 1px solid var(--space-line, #eef3f8);
}

.group-list-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 10px 14px 12px;
}

.group-list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.group-list li {
  margin: 0 0 8px;
}

.group-pick {
  width: 100%;
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

small {
  display: block;
  color: var(--space-muted, #64748b);
  font-size: 12px;
  overflow-wrap: anywhere;
}

button[aria-pressed=true] small {
  color: rgba(255, 255, 255, 0.9);
}

.group-editor-card {
  padding: 0;
}

.group-form-compact {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 12px;
  align-items: end;
  padding: 12px 14px 8px;
}

.name-label {
  min-width: 0;
}

.compact-check {
  flex-direction: row;
  align-items: center;
  gap: 8px;
  white-space: nowrap;
}

.helper-text,
.footer-note {
  padding: 0 14px;
}

.editor-block {
  padding: 10px 14px 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.editor-members-block {
  flex: 1;
  min-height: 140px;
  border-top: 1px solid var(--space-line, #eef3f8);
}

.editor-domains-block {
  flex: 0 0 auto;
  max-height: max(104px, 34%);
  overflow: auto;
  border-top: 1px solid var(--space-line, #eef3f8);
}

.subheader-row {
  justify-content: space-between;
}

.table-scroll,
.scroll {
  min-height: 0;
  overflow: auto;
  border: 1px solid var(--space-line, #e4eaf1);
  border-radius: 8px;
}

.table-scroll {
  flex: 1;
}

.chips {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  list-style: none;
  padding: 0;
  margin: 0;
}

.chips li {
  background: var(--space-selection, #edf3fb);
  padding: 5px 8px;
  border-radius: 8px;
}

.chips button {
  padding: 2px 8px;
}

.ad-group-details {
  border: 1px solid var(--space-line, #dce4ed);
  border-radius: 8px;
  padding: 8px 10px;
}

.ad-group-details summary {
  cursor: pointer;
  font-weight: 600;
}

.search-inline {
  flex: 1;
  min-width: 240px;
}

.candidates {
  list-style: none;
  padding: 0;
  margin: 10px 0 0;
  max-height: 220px;
  overflow: auto;
  border: 1px solid var(--space-line, #e4eaf1);
  border-radius: 8px;
}

.candidates li {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px;
  border-bottom: 1px solid var(--space-line, #e4eaf1);
}

.candidates li:last-child {
  border-bottom: 0;
}

.picker-panel-card {
  padding: 0;
}

.picker-host {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 8px;
  container: group-picker / inline-size;
}

.empty-state-card {
  justify-content: center;
  align-items: center;
  text-align: center;
  padding: 24px;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  min-height: 32px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid var(--space-line, #dce4ed);
  background: var(--space-selection, #edf3fb);
  color: var(--space-text, #27405e);
}

.status-pill.warning {
  background: #fff7e5;
  border-color: #ead08b;
  color: #7a5412;
}

.error {
  white-space: pre-line;
  padding: 12px;
  background: var(--space-danger-bg, #fff0ee);
  color: var(--space-danger, #942b20);
  border: 1px solid rgba(148, 43, 32, 0.14);
  border-radius: 10px;
}

.notice {
  padding: 12px;
  background: var(--space-bg, #eaf8f0);
  color: #176047;
  border: 1px solid rgba(23, 96, 71, 0.14);
  border-radius: 10px;
}

th,
td {
  padding: 8px 10px;
  border-bottom: 1px solid var(--space-line, #dce4ed);
  overflow-wrap: anywhere;
  vertical-align: top;
}

table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}

thead {
  position: sticky;
  top: 0;
  background: var(--space-bg, #f3f6fb);
  z-index: 1;
}

.actions-cell {
  text-align: right;
}

.thin-scrollbar {
  scrollbar-width: thin;
  scrollbar-color: rgba(120, 140, 170, 0.7) transparent;
}

.thin-scrollbar::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}

.thin-scrollbar::-webkit-scrollbar-track {
  background: transparent;
}

.thin-scrollbar::-webkit-scrollbar-thumb {
  background: rgba(120, 140, 170, 0.45);
  border-radius: 999px;
}

@media (max-width: 1200px) {
  .structure-page {
    overflow: auto;
  }
}

@media (max-width: 800px) {
  .structure-page {
    padding: 12px;
  }

  .selectors,
  .group-form-compact {
    grid-template-columns: 1fr;
  }

  .top-tabs,
  .card-header,
  .subheader-row,
  .preview-header {
    flex-direction: column;
    align-items: stretch;
  }

  .department-meta {
    white-space: normal;
  }
}

/* A missing/indefinite parent height must never collapse the page. The default
   Groups layout is visible in normal flow (SSR, slow hydration, no observer).
   The measured variant below is independent of intermediary Nuxt wrappers. */
.structure-wrapper--groups {
  box-sizing: border-box;
  height: auto;
  min-height: 0;
  min-width: 0;
  overflow: visible;
  --group-divider: color-mix(in srgb, var(--space-panel, #fff) 90%, #000);
}

.structure-wrapper--groups.structure-wrapper--bounded {
  height: var(--space-groups-height);
  overflow: auto;
}

:global(html:is(.dark, .dark-mode):not([data-space-contrast="high"]) .structure-wrapper--groups) {
  --group-divider: color-mix(in srgb, var(--space-panel, #344757) 88%, #fff);
}

:global(html[data-space-contrast="high"] .structure-wrapper--groups) {
  --group-divider: #cbd5e1;
  --space-panel: #fff;
  --space-line: #475569;
  --space-text: #111827;
  --space-muted: #334155;
  --space-bg: #f1f5f9;
  --space-selection: #dbeafe;
  --space-accent: #1e40af;
  --space-success: #166534;
  --space-danger: #991b1b;
}

.structure-wrapper--groups > :first-child { flex: 0 0 auto; }
.structure-wrapper--groups .structure-page {
  flex: 1 0 auto;
  min-height: 0;
  overflow: visible;
  container: groups-page / inline-size;
}
.structure-wrapper--groups .structure-page > :not(.groups-section) { flex-shrink: 0; }
.structure-wrapper--groups .groups-section { flex: 1 0 auto; }
.structure-wrapper--groups .group-workspace { height: auto; grid-template-rows: auto; }
.structure-wrapper--groups .workspace-card { height: auto; }
.structure-wrapper--groups .group-list-scroll { max-height: 55dvh; }
.structure-wrapper--groups .table-scroll { max-height: 55dvh; }
.structure-wrapper--groups .picker-host { flex: 0 0 auto; height: clamp(360px, 55dvh, 620px); }

.structure-wrapper--bounded .structure-page {
  flex: 1 1 0%;
  min-height: 0;
  overflow: auto;
}
.structure-wrapper--bounded .groups-section { flex: 1 1 0%; min-height: 320px; }
.structure-wrapper--bounded .group-workspace { height: 100%; grid-template-rows: minmax(0, 1fr); }
.structure-wrapper--bounded .workspace-card { height: 100%; }
.structure-wrapper--bounded .group-list-scroll,
.structure-wrapper--bounded .table-scroll { max-height: none; }
.structure-wrapper--bounded .picker-host { flex: 1 1 0%; height: auto; }
.structure-wrapper--groups :is(.error, .notice) { max-height: 112px; overflow: auto; }
.structure-wrapper--groups .notice { color: var(--space-success, #176047); }

.group-workspace .card-header { flex-wrap: wrap; }
.group-workspace .card-header > div { min-width: 0; }
.group-workspace .card-header,
.group-list-card > .compact-label,
.group-list-card > .footer-note,
.group-editor-card > .group-form-compact,
.group-editor-card > .helper-text { flex-shrink: 0; }
.group-editor-card { overflow: auto; }
.group-workspace .card-header { padding: 8px 10px; gap: 6px; }
.group-workspace .card-header button { padding: 5px 8px; }
.group-workspace .card-header h2 { font-size: 16px; }
.group-form-compact { padding: 8px 10px 6px; gap: 8px; }
.group-form-compact input:not([type=checkbox]) { padding: 6px 8px; }
.group-workspace .editor-block { padding: 8px 10px; gap: 6px; }
.editor-domains-block .helper-text, .editor-members-block .footer-note { padding: 0; }
.search-inline { min-width: min(100%, 240px); }
.group-workspace .subheader-row { gap: 4px 8px; }
.group-workspace .subheader-row > a { overflow-wrap: anywhere; }
.empty-state-card { grid-column: 2 / -1; }

.group-members-table { table-layout: fixed; }
.member-state-col { width: 37%; }
.member-actions-col { width: 84px; }
.group-members-table :is(th, td) {
  box-sizing: border-box;
  height: 28px;
  padding: 2px 6px;
  line-height: 1.25;
  vertical-align: middle;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  overflow-wrap: normal;
}
.group-members-table thead th { background: var(--space-bg, #f3f6fb); }
.group-members-table th:last-child { text-align: right; }
.group-members-table .actions-cell { overflow: visible; }
.member-actions { display: flex; justify-content: flex-end; align-items: center; gap: 4px; }
.member-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 24px;
  width: 24px;
  height: 24px;
  padding: 2px;
  border-radius: 4px;
  background: transparent;
  box-sizing: border-box;
}
.member-action svg { display: block; width: 16px; height: 16px; flex: none; }
.member-action--activate { color: var(--space-success, #166534); }
.member-action--remove { color: var(--space-danger, #b42318); }
.member-action:hover:not(:disabled) { background: var(--space-selection, #eaf2ff); }
.member-action:focus-visible { outline: 2px solid currentColor; outline-offset: 0; }

/* Respond to workspace width, not just the window (sidebar may be expanded).
   Narrow windows stack cards inside the Groups section; large tables stay bounded. */
@container groups-page (max-width: 1120px) {
  .structure-wrapper--groups .groups-section { overflow: auto; }
  .structure-wrapper--groups .group-workspace { height: auto; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto; }
  .structure-wrapper--groups .workspace-card { height: auto; }
  .structure-wrapper--groups .group-list-card { max-height: 260px; }
  .group-editor-card { overflow: visible; }
  .editor-members-block { flex: 0 0 auto; min-height: 0; }
  .structure-wrapper--groups .table-scroll { flex: 0 0 auto; max-height: 45dvh; }
  .editor-domains-block { max-height: 36dvh; }
  .structure-wrapper--groups .picker-host { flex: 0 0 auto; height: clamp(390px, 57dvh, 620px); }
  .empty-state-card { grid-column: auto; }
}

</style>

<style>
/* Keep a scrolling escape route when Nuxt marks this page as contained or
   inserts intermediary wrappers. No global height lock is needed; the actual
   Groups page uses the measured height of main. Only this tab matches. */
html[data-space-shell="app"] .main-content:has(.structure-wrapper--groups) {
  overflow-y: auto;
}
html[data-space-shell="app"] .space-page-frame:has(.structure-wrapper--groups) {
  height: auto;
  min-height: 0;
  overflow: visible;
}
</style>
