import { OINTO_DICTIONARY_TABS, OINTO_LOCATION_KINDS, type OintoDictionaryKind, type OintoDictionaryInput } from '../../../shared/ointo-dictionaries';

export class OintoInputError extends Error {}
function fail(message: string): never { throw new OintoInputError(message); }
export function dictionaryKind(value: unknown): OintoDictionaryKind {
  if (!OINTO_DICTIONARY_TABS.some(t => t.key === value)) fail('Неизвестный справочник.');
  return value as OintoDictionaryKind;
}
function text(value: unknown, label: string, max: number, optional = false): string | null {
  if (optional && (value === null || value === undefined || value === '')) return null;
  if (typeof value !== 'string' || /[\u0000-\u001f\u007f]/u.test(value)) fail(`Некорректное поле «${label}».`);
  const v = value.trim().replace(/\s+/gu, ' ');
  if (!v && optional) return null;
  if (!v || v.length > max) fail(`Поле «${label}»: от 1 до ${max} символов.`);
  return v;
}
export function positiveId(value: unknown, label = 'ID'): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 2147483647) fail(`Некорректное поле «${label}».`);
  return value;
}
function optionalId(value: unknown, label: string): number | null { return value === null || value === undefined ? null : positiveId(value, label); }
export function parseDictionaryInput(kind: OintoDictionaryKind, raw: unknown, edit: boolean): OintoDictionaryInput {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('Ожидаются данные карточки.');
  const b = raw as Record<string, unknown>;
  const common = ['code','name','isActive', ...(edit ? ['version'] : [])];
  const extra = kind === 'units' ? ['symbol','decimalPlaces'] : kind === 'locations' ? ['kind','parentId'] : kind === 'catalog' ? ['shortName','typeId','unitId','trackingMode','manufacturerId','model'] : [];
  if (Object.keys(b).some(k => ![...common,...extra].includes(k))) fail('Обнаружено неизвестное поле.');
  const code = text(b.code,'Код',80)!.toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_.-]{0,79}$/.test(code)) fail('Код: латинские буквы, цифры, точка, дефис и подчёркивание.');
  if (typeof b.isActive !== 'boolean') fail('Укажите состояние записи.');
  const data: OintoDictionaryInput = { code, name: text(b.name,'Название',512)!, isActive: b.isActive };
  if (edit) data.version = positiveId(b.version,'Версия');
  if (kind === 'units') {
    data.symbol = text(b.symbol,'Обозначение',32)!;
    if (typeof b.decimalPlaces !== 'number' || !Number.isInteger(b.decimalPlaces) || b.decimalPlaces < 0 || b.decimalPlaces > 6) fail('Точность: целое число от 0 до 6.');
    data.decimalPlaces = b.decimalPlaces;
  }
  if (kind === 'locations') {
    if (!OINTO_LOCATION_KINDS.some(k => k.value === b.kind)) fail('Выберите тип места хранения.');
    data.kind = b.kind as OintoDictionaryInput['kind']; data.parentId = optionalId(b.parentId,'Родительское место');
  }
  if (kind === 'catalog') {
    data.shortName = text(b.shortName,'Внутреннее название',255,true);
    data.typeId = positiveId(b.typeId,'Тип'); data.unitId = positiveId(b.unitId,'Единица измерения');
    if (b.trackingMode !== 'SERIAL' && b.trackingMode !== 'QUANTITY') fail('Выберите способ учёта.');
    data.trackingMode = b.trackingMode;
    data.manufacturerId = optionalId(b.manufacturerId,'Производитель'); data.model = text(b.model,'Модель',255,true);
  }
  return data;
}
export function parseDictionaryQuery(raw: Record<string, unknown>) {
  const q = raw.q === undefined || (typeof raw.q === 'string' && !raw.q.trim()) ? '' : text(raw.q,'Поиск',200)!;
  const page = raw.page === undefined ? 1 : typeof raw.page === 'string' && /^\d{1,5}$/.test(raw.page) ? Number(raw.page) : 0;
  if (page < 1 || page > 10000) fail('Некорректный номер страницы.');
  const archived = raw.archived === '1';
  if (raw.archived !== undefined && raw.archived !== '1' && raw.archived !== '0') fail('Некорректный фильтр архива.');
  return { q, page, archived };
}
/** Walk the proposed parent's ancestors; all writes are serialized on the server. */
export function assertLocationParent(id: number | null, parentId: number | null, parents: ReadonlyMap<number, number | null>) {
  const seen = new Set<number>();
  let current = parentId;
  while (current !== null) {
    if (current === id || seen.has(current)) fail('Циклическая связь мест хранения запрещена.');
    if (!parents.has(current)) fail('Родительское место хранения не найдено.');
    seen.add(current); current = parents.get(current)!;
  }
}
