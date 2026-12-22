// Entries with separate permissions are different export scopes, even when they share a tab.
export const handbookTitles = {
  plp: 'ПЛП',
  materials: 'Материалы',
  organizations: 'Организации',
  manufacturers: 'Производители',
  counterparties: 'Организации РРД',
  objects: 'Объекты',
  reviewObjects: 'Объекты РРД',
  locations: 'Места отбора проб',
  contracts: 'Договоры',
  layers: 'Слои и конструктивы',
  types: 'Коды документов',
  concrete: 'Бетонные смеси'
} as const
export type HandbookKind = keyof typeof handbookTitles

export function isHandbookKind(key: unknown): key is HandbookKind {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(handbookTitles, key)
}

export const xlsxType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

export function handbookFilename(kind: HandbookKind, now = new Date()) {
  const day = new Intl.DateTimeFormat('ru-RU', {timeZone:'Europe/Moscow', year:'numeric', month:'2-digit', day:'2-digit'}).format(now)
  return `УЛК — ${handbookTitles[kind]} — ${day}.xlsx`
}
