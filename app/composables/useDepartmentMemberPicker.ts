import { ref, computed, watch, onMounted, onBeforeUnmount, type Ref } from 'vue'
import type { StructureMember } from '~~/shared/types/structure-member'
export const memberKey = (m: StructureMember) => m.cachedOnly ? `ad:${m.directoryObjectId || m.cacheLogin}` : `user:${m.id}`
/** Search the already-authorized browse response. Never resolve identities by fuzzy text. */
function normalize(value: string) {
  return value.normalize('NFKC').toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/\s+/g, ' ').trim()
}

export function memberLogin(m: StructureMember) {
  // memberOption uses "login or email · status" for registered users.
  return m.cacheLogin || (m.detail || '').split('·')[0]?.trim() || ''
}

export function findDirectoryMembers(rows: StructureMember[], search: string) {
  const q = normalize(search)
  if (!q) return []
  const id = /^(?:id\s*[:#]?\s*|#)?(\d+)$/.exec(q)?.[1]
  if (id) return rows.filter(m => !m.cachedOnly && m.id > 0 && String(m.id) === id)
  const words = q.split(' ')
  const exact: StructureMember[] = []
  const matches: StructureMember[] = []
  for (const member of rows) {
    const login = normalize(memberLogin(member))
    const name = normalize(member.name)
    if (login === q || name === q) exact.push(member)
    else if (words.every(word => name.includes(word) || login.includes(word))) matches.push(member)
  }
  return exact.concat(matches)
}

export function useDepartmentMemberPicker(members: Ref<StructureMember[]>, busy: Ref<boolean>) {
  const rows = ref<StructureMember[]>([]), selected = ref(new Set<string>())
  const department = ref(''), departmentSearch = ref(''), search = ref('')
  const loading = ref(false), error = ref(''), warning = ref('')
  const memberIds = computed(() => new Set(members.value.map(m => m.id)))
  const directoryIds = computed(() => new Set(members.value.map(m => m.directoryObjectId?.toLowerCase()).filter(Boolean)))
  const included = (m: StructureMember) => (!m.cachedOnly && memberIds.value.has(m.id))
    || (!!m.directoryObjectId && directoryIds.value.has(m.directoryObjectId.toLowerCase()))
  const byDepartment = computed(() => {
    const map = new Map<string, StructureMember[]>()
    for (const m of rows.value) {
      const key = m.departmentName || 'Без отдела'
      const group = map.get(key)
      if (group) group.push(m)
      else map.set(key, [m])
    }
    return map
  })
  const departments = computed(() => [...byDepartment.value.keys()].sort((a,b) => a.localeCompare(b,'ru')))
  const visibleDepartments = computed(() => departments.value.filter(d => normalize(d).includes(normalize(departmentSearch.value))))
  const departmentRows = (d: string) => byDepartment.value.get(d) ?? []
  const visibleRows = computed(() => departmentRows(department.value).filter(m => normalize(m.name + ' ' + m.detail).includes(normalize(search.value))))
  const globalSearch = ref('')
  const searching = computed(() => Boolean(globalSearch.value.trim()))
  const matches = computed(() => findDirectoryMembers(rows.value, globalSearch.value))
  const checked = (m: StructureMember) => included(m) || selected.value.has(memberKey(m))
  const state = (items: StructureMember[]) => ({ all: items.length > 0 && items.every(checked), some: items.some(checked) && !items.every(checked) })
  function toggle(items: StructureMember[], value: boolean) {
    if (busy.value || loading.value) return
    const next = new Set(selected.value)
    for (const m of items) if (!included(m)) { if (value) next.add(memberKey(m)); else next.delete(memberKey(m)) }
    selected.value = next
  }
  const chosen = computed(() => rows.value.filter(m => selected.value.has(memberKey(m)) && !included(m)))
  let alive = true, sequence = 0
  async function load() {
    const seq = ++sequence; loading.value = true; error.value = ''
    try {
      const r = await $fetch<{ items: StructureMember[]; warning?: string }>('/api/admin/directory-users/browse')
      if (!alive || seq !== sequence) return
      rows.value = r.items; warning.value = r.warning || ''
      const available = new Set(r.items.filter(m => !included(m)).map(memberKey))
      selected.value = new Set([...selected.value].filter(k => available.has(k)))
      if (!departments.value.includes(department.value)) department.value = departments.value[0] || ''
    } catch { if (alive && seq === sequence) error.value = 'Не удалось загрузить сотрудников. Повторите обновление списка.' }
    finally { if (alive && seq === sequence) loading.value = false }
  }
  watch(members, () => {
    if (selected.value.size) selected.value = new Set(chosen.value.map(memberKey))
  }, { deep: true })
  onMounted(() => { void load(); window.addEventListener('space-ad-cache-updated', load) })
  onBeforeUnmount(() => { alive = false; sequence++; window.removeEventListener('space-ad-cache-updated', load) })
  return { rows, selected, globalSearch, searching, matches, department, departmentSearch, search, loading, error, warning, visibleDepartments, departmentRows,
    visibleRows, included, checked, state, toggle, chosen, load }
}
