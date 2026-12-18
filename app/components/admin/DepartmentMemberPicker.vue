<script setup lang="ts">
import { ref, toRef, watch } from 'vue'
import type { StructureMember } from '~~/shared/types/structure-member'
import { useDepartmentMemberPicker, memberKey, memberLogin } from '~/composables/useDepartmentMemberPicker'
import { formatStructureMemberName } from '~/utils/format-structure-member-name'
const props = defineProps<{ members: StructureMember[]; busy: boolean; progress: string; compact?: boolean; targetName?: string }>()
const emit = defineEmits<{ add: [items: StructureMember[]] }>()
const { rows, selected, globalSearch, searching, matches, department, departmentSearch, search, loading, error, warning, visibleDepartments,
  departmentRows, visibleRows, included, checked, state, toggle, chosen, load } = useDepartmentMemberPicker(toRef(props, 'members'), toRef(props, 'busy'))
const globalInput = ref<HTMLInputElement | null>(null)
const results = ref<HTMLElement | null>(null)
watch(globalSearch, () => { if (results.value) results.value.scrollTop = 0 })
function clearSearch() {
  globalSearch.value = ''
  globalInput.value?.focus()
}
function accountState(m: StructureMember) {
  if (m.cachedOnly) return m.accountDisabled ? 'Отключён в AD' : 'Только кэш AD'
  return m.status === 'ACTIVE' ? 'Активен' : 'Вход не разрешён'
}
function addOne(member: StructureMember) {
  if (!props.busy && !loading.value && !included(member)) emit('add', [member])
}
</script>
<template>
  <div class="member-picker" :class="{ 'member-picker--compact': compact }">
    <div class="picker-bar"><strong>Подбор сотрудников</strong><span>В каталоге: {{ rows.length }}</span><button :disabled="busy || loading" @click="load">Обновить список</button></div>
    <p v-if="loading" role="status">Загрузка сотрудников…</p><p v-if="error" role="alert">{{ error }}</p><p v-if="warning" role="status">{{ warning }}</p>
    <div class="directory-search">
      <label class="directory-input">
        <span>Поиск по всем отделам</span>
        <input ref="globalInput" v-model="globalSearch" placeholder="ФИО, логин или ID сотрудника"
          autocomplete="off" maxlength="160" :disabled="busy" @keydown.esc.prevent="clearSearch"
          @keydown.enter.prevent />
      </label>
      <button v-if="globalSearch" type="button" :disabled="busy" @click="clearSearch">Очистить</button>
    </div>
    <template v-if="searching">
      <div class="directory-summary">
        <span role="status">Найдено сотрудников — {{ matches.length }}</span>
        <strong :title="targetName">{{ targetName?.trim() ? 'Группа «' + targetName.trim() + '»' : 'Новая группа' }}</strong>
      </div>
      <div ref="results" class="directory-results" role="region" aria-label="Результаты поиска по всем отделам">
        <p v-if="!matches.length && !loading && !error" class="directory-empty">
          Сотрудники не найдены. Проверьте фамилию, логин или ID.
        </p>
        <ul v-else>
          <li v-for="m in matches" :key="memberKey(m)" class="directory-row">
            <div class="directory-person">
              <strong>{{ m.name }}</strong>
              <small>{{ [memberLogin(m), !m.cachedOnly && m.id > 0 ? 'ID ' + m.id : ''].filter(Boolean).join(' · ') }}</small>
              <small>{{ m.departmentName || 'Без отдела' }}</small>
            </div>
            <div class="directory-action">
              <small>{{ accountState(m) }}</small>
              <span v-if="included(m)" class="directory-included">Уже в составе</span>
              <button v-else type="button" class="primary" :disabled="busy || loading"
                :aria-label="'Добавить ' + m.name + ' (' + memberLogin(m) + ') в группу ' + (targetName || '')"
                @click="addOne(m)">Добавить</button>
            </div>
          </li>
        </ul>
      </div>
      <p v-if="chosen.length">В отделах отдельно отмечено сотрудников — {{ chosen.length }}. Кнопка «Добавить» добавит только одного человека.</p>
      <p role="status">{{ progress || 'После добавления нажмите «Сохранить группу и состав».' }}</p>
    </template>
    <p v-show="!searching">Или выберите сотрудников по отделам. Галочка рядом с отделом отмечает всех его текущих сотрудников.</p>
    <div v-show="!searching" class="picker-columns">
      <section aria-label="Отделы для подбора"><label>Отделы<input v-model="departmentSearch" placeholder="Найти отдел" :disabled="busy" /></label>
        <div class="department-list"><div v-for="d in visibleDepartments" :key="d" class="department-row" :class="{ current: department === d }">
          <input type="checkbox" :aria-label="`Выбрать сотрудников отдела ${d}`" :checked="state(departmentRows(d)).all" :indeterminate="state(departmentRows(d)).some" :disabled="busy || loading" @change="toggle(departmentRows(d), ($event.target as HTMLInputElement).checked)" />
          <button :disabled="busy" :aria-pressed="department === d" @click="department = d">{{ d }} <small>{{ departmentRows(d).length }}</small></button>
        </div><p v-if="!visibleDepartments.length && !loading">Отделы не найдены.</p></div>
      </section>
      <section aria-label="Сотрудники отдела"><label><span :title="`Сотрудники — ${department || 'выберите отдел'}`">Сотрудники — {{ department || 'выберите отдел' }}</span><input v-model="search" placeholder="Фамилия или логин в выбранном отделе" :disabled="busy" /></label>
        <div class="employee-list"><table><colgroup v-if="compact"><col class="picker-checkbox-col" /><col /><col class="picker-state-col" /></colgroup><thead><tr><th><input type="checkbox" aria-label="Выбрать всех найденных сотрудников отдела" :checked="state(visibleRows).all" :indeterminate="state(visibleRows).some" :disabled="busy || loading || !visibleRows.length" @change="toggle(visibleRows, ($event.target as HTMLInputElement).checked)" /></th><th>{{ compact ? 'Сотрудник' : 'Сотрудник / логин' }}</th><th>Состояние</th></tr></thead><tbody>
          <tr v-for="m in visibleRows" :key="memberKey(m)"><td><input type="checkbox" :aria-label="`Выбрать ${m.name}`" :checked="checked(m)" :disabled="busy || loading || included(m)" @change="toggle([m], ($event.target as HTMLInputElement).checked)" /></td><td :title="compact ? [m.name, m.detail].filter(Boolean).join(' · ') : undefined">{{ compact ? formatStructureMemberName(m.name) : m.name }}<small v-if="!compact">{{ m.detail }}</small></td><td :title="compact ? (included(m) ? 'Уже в составе' : m.cachedOnly ? 'Только кэш AD' : m.status === 'ACTIVE' ? 'Активен' : 'Вход не разрешён') : undefined">{{ included(m) ? 'Уже в составе' : m.cachedOnly ? 'Только кэш AD' : m.status === 'ACTIVE' ? 'Активен' : 'Вход не разрешён' }}</td></tr>
        </tbody></table><p v-if="!visibleRows.length && !loading">Сотрудники не найдены.</p></div>
      </section>
    </div>
    <div v-show="!searching" class="picker-bar"><span>Выбрано новых: {{ chosen.length }}</span><button :disabled="busy || !chosen.length" @click="selected = new Set()">Снять выбор</button><button class="primary" :disabled="busy || loading || !chosen.length" @click="emit('add', [...chosen])">Добавить выбранных ({{ chosen.length }})</button><span role="status">{{ progress }}</span></div>
    <p>При добавлении из кэша AD сразу создаётся запись Space без права входа. Она останется и при отмене изменений группы.</p>
  </div>
</template>
<style scoped>
.member-picker { margin:14px 0; border:1px solid var(--space-line, #dce4ed); border-radius:8px; padding:12px; font-size:13px; }
.picker-bar { display:flex; flex-wrap:wrap; align-items:center; gap:10px; } p { color:var(--space-muted, #607089); margin:8px 0; line-height:1.4; }
.picker-columns { display:grid; grid-template-columns:minmax(180px, .8fr) minmax(300px, 1.8fr); gap:12px; }section { min-width:0; }
label { display:flex; flex-direction:column; gap:6px; margin:8px 0; } input:not([type=checkbox]) { padding:7px; width:100%; min-width:0; border:1px solid var(--space-line, #bdcada); border-radius:5px; font:inherit; }
.department-list,.employee-list { height:330px; overflow:auto; border:1px solid var(--space-line, #dce4ed); border-radius:5px; }
.department-row { display:flex; align-items:center; padding:5px 8px; gap:8px; border-bottom:1px solid var(--space-line, #edf1f6); }.department-row.current { background:var(--space-selection, #eaf2ff); }.department-row button { flex:1; border:0; background:transparent; text-align:left; overflow-wrap:anywhere; }
button { font:inherit; padding:6px 9px; border:1px solid var(--space-line, #bdcada); border-radius:5px; color:var(--space-accent, #25486d); background:var(--space-panel, white); cursor:pointer; }button:disabled { opacity:.5; cursor:default; }.primary { background:#2563b8; color:white; }
table { width:100%; border-collapse:collapse; text-align:left; }th,td { padding:7px; border-bottom:1px solid var(--space-line, #e4eaf1); }thead { position:sticky; top:0; background:var(--space-bg, #f3f6fb); }small { display:block; color:var(--space-muted, #64748b); font-size:12px; overflow-wrap:anywhere; }
@media(max-width:650px) { .picker-columns { grid-template-columns:1fr; }.department-list { height:170px; }.employee-list { height:280px; } }

/* Opt-in: only the Groups workspace changes; other picker consumers stay intact. */
.member-picker--compact {
  box-sizing: border-box;
  height: 100%;
  min-height: 0;
  margin: 0;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  color: var(--space-text, #172b4d);
}
.member-picker--compact > :not(.picker-columns) { flex-shrink: 0; }
.member-picker--compact > p { margin: 0; }
.member-picker--compact > .picker-bar { gap: 5px 8px; }
.member-picker--compact > .picker-bar > strong { display: none; }
.member-picker--compact .picker-bar button { padding: 5px 8px; }
.member-picker--compact .picker-columns {
  flex: 1 1 0;
  min-height: 120px;
  grid-template-columns: minmax(0, .8fr) minmax(0, 1.2fr);
  grid-template-rows: minmax(0, 1fr);
  gap: 8px;
}
.member-picker--compact .picker-columns > section {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
}
.member-picker--compact label { flex: 0 0 auto; min-width: 0; margin: 0 0 5px; gap: 4px; }
.member-picker--compact label > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.member-picker--compact input:not([type=checkbox]) {
  box-sizing: border-box;
  padding: 5px 6px;
  background: var(--space-panel, #fff);
  color: var(--space-text, #172b4d);
}
.member-picker--compact .department-list,
.member-picker--compact .employee-list { flex: 1 1 0; height: auto; min-height: 0; width: 100%; }
.member-picker--compact .department-row { gap: 5px; padding: 3px 5px; }
.member-picker--compact .department-row button { min-width: 0; padding: 4px 2px; }
.member-picker--compact .employee-list table { table-layout: fixed; }
.member-picker--compact .picker-checkbox-col { width: 28px; }
.member-picker--compact .picker-state-col { width: 40%; }
.member-picker--compact .employee-list :is(th, td) {
  box-sizing: border-box;
  height: 28px;
  padding: 2px 6px;
  line-height: 1.25;
  vertical-align: middle;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.member-picker--compact .employee-list :is(th, td):first-child { text-align: center; padding-inline: 3px; }
.member-picker--compact .employee-list input[type=checkbox] { vertical-align: middle; margin: 0; }
.member-picker--compact .employee-list thead { z-index: 1; }
.member-picker--compact .employee-list thead th { background: var(--space-bg, #f3f6fb); }
@container group-picker (max-width: 450px) {
  .member-picker--compact .picker-columns {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(105px, .8fr) minmax(110px, 1.2fr);
    min-height: 230px;
  }
}
.directory-search, .directory-summary {
  display:flex; align-items:flex-end; gap:8px; min-width:0;
}
.directory-summary { justify-content:space-between; align-items:center; flex-wrap:wrap; gap:3px 10px; }
.directory-summary strong { max-width:100%; white-space:nowrap; text-overflow:ellipsis; overflow:hidden; }
.member-picker .directory-input { flex:1; min-width:0; gap:4px; margin:0; }
.member-picker .directory-input > span { font-weight:600; }
.member-picker .directory-input input { box-sizing:border-box; }
.member-picker .directory-input input:focus { outline:2px solid var(--space-accent, #2563b8); outline-offset:1px; }
.directory-results {
  height:330px; min-height:85px; overflow:auto; overscroll-behavior:contain;
  border:1px solid var(--space-line, #dce4ed); border-radius:5px;
}
.member-picker--compact > .directory-results { flex:1 1 0; height:auto; }
.directory-results ul { padding:0; margin:0; list-style:none; }
.directory-results .directory-empty { padding:12px; margin:0; }
.directory-row { display:flex; flex-wrap:wrap; align-items:center; gap:5px 12px; padding:8px 10px; }
.directory-row + .directory-row { border-top:1px solid var(--space-line, #e4eaf1); }
.directory-person { flex:1 1 155px; min-width:0; overflow-wrap:anywhere; }
.directory-person small, .directory-action small { margin-top:2px; }
.directory-action { display:flex; align-items:flex-end; gap:4px; flex-direction:column; margin-left:auto; }
.directory-included { color:var(--space-success, #15714f); font-weight:600; }
.member-picker--compact:has(.directory-search) { overflow:auto; }
</style>
