/** Stable section identity; no separate department or user records. */
export const OINTO_TITLE = 'Отдел инженерно-технического обеспечения (ОИТО)';
export const OINTO_PATH = '/departments/ointo';
export const OINTO_RESOURCE = 'ointo.section';
export const OINTO_SECTIONS = [
  { key: 'registry', label: 'Реестр оборудования', icon: 'lucide:database' },
  { key: 'metrology', label: 'Метрология', icon: 'lucide:gauge' },
  { key: 'receipt', label: 'Поступление', icon: 'lucide:package-plus' },
  { key: 'issue', label: 'Выдача', icon: 'lucide:package-minus' },
  { key: 'inventory', label: 'Инвентаризация', icon: 'lucide:clipboard-list' },
  { key: 'dictionaries', label: 'Справочники', icon: 'lucide:library' },
] as const;

export function ointoSection(value: unknown): typeof OINTO_SECTIONS[number]['key'] {
  return OINTO_SECTIONS.find(section => section.key === value)?.key ?? 'registry';
}
