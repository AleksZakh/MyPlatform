import { OINTO_PATH, OINTO_TITLE } from '../ointo';

export interface NavigationItem { label: string; to: string; description?: string; icon?: string }
export interface NavigationData { isSystemAdmin?: boolean; tools: NavigationItem[]; sections: NavigationItem[]; departments: { key: string; name: string }[] }
// Explicit routes: never construct links to a department page that does not exist yet.
// A future department page registers its route here and uses its stable Department.key.
export const departmentPages = [
  { key: 'hr', label: 'Отдел кадров', to: '/departments/hr' },
  { key: 'it', label: 'Отдел информационных технологий (ОИТ)', to: '/departments/it' },
  { key: 'diagnostic', label: 'Диагностика', to: '/departments/diagnostic' },
  { key: 'lab', label: 'Лабораторный контроль', to: '/departments/lab' },
  { key: 'upts', label: 'УПТС', to: '/departments/upts' },
  { key: 'ointo', label: OINTO_TITLE, to: OINTO_PATH },
] as const
export const toolPages = [
  { label: 'Администрирование данных', to: '/admin/data', description: 'Поиск и сравнение дублей, сокращения и исключения по подразделениям.', icon: 'lucide:database', adminOnly: true },
  // SPACE_NEWS_V1
  { label: 'Управление новостями', to: '/admin/news', description: 'Корпоративные новости, объявления и обновления Space.', icon: 'lucide:newspaper', adminOnly: true },
  { label: 'Статистика', to: '/admin/statistics', description: 'Использование разделов, документов и коммуникаций Space.', icon: 'lucide:chart-no-axes-combined', resource: 'system.usage-statistics' },
  { label: 'Пользователи онлайн', to: '/online', description: 'Кто сейчас работает в Space: сотрудники в сети и отошедшие.', icon: 'lucide:users-round', resource: 'admin.center' },
  { label: 'Видео библиотеки', to: '/library/video-settings', description: 'Лимит загрузки учебных видео.', icon: 'lucide:video', resource: 'library.manage' },
  { label: 'Настройки экспорта', to: '/admin/export-settings', description: 'Ограничение количества записей в выгрузке реестра.', icon: 'lucide:download', adminOnly: true },
  { label: 'Файловое хранилище', to: '/admin/files', description: 'Каталоги, документы и связи с записями реестра.', icon: 'lucide:folder-open', adminOnly: true },
  { label: 'Пользователи', to: '/admin/users', description: 'Учётные записи, профили и состояние сотрудников.', icon: 'lucide:users', resource: 'admin.users' },
  { label: 'Подразделения', to: '/admin/structure?tab=departments', description: 'Отделы из department в AD, сопоставление и состав.', icon: 'lucide:building-2', adminOnly: true },
  { label: 'Группы Space', to: '/admin/structure?tab=groups', description: 'Внутренние группы: пользователи и включённые группы AD.', icon: 'lucide:group', adminOnly: true },
  { label: 'Группы AD', to: '/admin/access?kind=domainGroup', description: 'Поиск и импорт групп безопасности из домена.', icon: 'lucide:network', adminOnly: true },
  { label: 'Права доступа', to: '/admin/access', description: 'Шаблоны прав подразделений, назначения сотрудникам и группам, источники доступа.', icon: 'lucide:shield-check', resource: 'admin.users' },
  { label: 'Журнал событий', to: '/admin/audit-log', description: 'Действия, изменения данных и отказы в доступе.', icon: 'lucide:history', resource: 'system.audit-log' },
  { label: 'Заявки', to: '/admin/registration-requests', description: 'Рассмотрение заявок на внешний доступ.', icon: 'lucide:clipboard-list', adminOnly: true },
] satisfies (NavigationItem & { resource?: string; adminOnly?: boolean })[]

/** Shared category for the admin dashboard and access navigation. */
export function isAccessStructureTool(tool: NavigationItem): boolean {
  return /^\/admin\/(access(?:-roles)?|structure)(?:[/?]|$)/.test(tool.to)
}

export function isAccessStructureActive(to: string, path: string, query: Record<string, unknown>): boolean {
  const [target, rawQuery = ''] = to.split('?')
  if (target !== path.replace(/\/+$/, '')) return false
  const params = new URLSearchParams(rawQuery)
  if (target === '/admin/structure') return (params.get('tab') || 'departments') === String(query.tab || 'departments')
  if (target === '/admin/access') return params.get('kind') === 'domainGroup' ? query.kind === 'domainGroup' : query.kind !== 'domainGroup'
  return true
}

export function breadcrumbs(path: string, query: Record<string, unknown>, departments: NavigationData['departments'] = [], customLabel?: string) {
  const result: NavigationItem[] = [{ label: 'Space', to: '/' }]
  const clean = path.replace(/\/+$/, '') || '/'
  if (clean === '/') return result
  if (clean === '/admin' || clean.startsWith('/admin/')) {
    result.push({ label: 'Инструменты', to: '/admin' })
    if (clean === '/admin') return result
    const tool = clean === '/admin/structure' ? toolPages.find(t => t.to.endsWith(query.tab === 'groups' ? 'tab=groups' : 'tab=departments'))
      : clean === '/admin/access' && query.kind === 'domainGroup' ? toolPages.find(t => t.to.endsWith('kind=domainGroup'))
      : toolPages.find(t => t.to === clean)
    if (tool) result.push({ label: tool.label, to: tool.to })
    else if (clean.startsWith('/admin/registration-requests/')) result.push({ label: 'Заявки', to: '/admin/registration-requests' }, { label: 'Карточка заявки', to: clean })
    else result.push({ label: customLabel || 'Администрирование', to: clean })
    return result
  }
  if (clean.startsWith('/departments/')) {
    const key = clean.split('/')[2]!
    const page = departmentPages.find(p => p.to === `/departments/${key}`)
    result.push({ label: departments.find(d => d.key === key)?.name || page?.label || 'Подразделение', to: page || clean === `/departments/${key}` ? `/departments/${key}` : '' })
    if (clean !== `/departments/${key}`) {
      const names: Record<string, string> = { projects: 'Задачи и проекты', sampling: 'Акты отбора проб', testprotocol: 'Протоколы испытаний', documents: 'Документы', vacancies: 'Вакансии', ticket: 'Техподдержка', wiki: 'База знаний', gis: 'ГИС', aisisso: 'АИС ИССО' }
      result.push({ label: customLabel || names[clean.split('/').at(-1)!] || 'Ресурс отдела', to: clean })
    }
    return result
  }
  const names: Record<string,string> = { '/ad/browser': 'Телефонный справочник', '/projects': 'Задачи и проекты', '/library': 'Библиотека', '/library/video-settings': 'Видео библиотеки — настройки', '/online': 'Пользователи онлайн', '/profile': 'Профиль', '/surveys': 'Центр проведения опросов', '/settings': 'Настройки', '/access-denied': 'Доступ ограничен' }
  result.push({ label: customLabel || names[clean] || 'Текущая страница', to: clean })
  return result
}
