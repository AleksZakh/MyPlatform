export const OINTO_DICTIONARIES_RESOURCE = 'ointo.dictionaries';
export const OINTO_DICTIONARY_TABS = [
  { key: 'catalog', label: 'Номенклатура', icon: 'lucide:library' },
  { key: 'types', label: 'Типы имущества', icon: 'lucide:shapes' },
  { key: 'units', label: 'Единицы измерения', icon: 'lucide:ruler' },
  { key: 'statuses', label: 'Статусы', icon: 'lucide:list-checks' },
  { key: 'territories', label: 'Территории', icon: 'lucide:map-pin' },
  { key: 'orgDepartments', label: 'Подразделения учёта имущества', icon: 'lucide:network' },
  { key: 'locations', label: 'Места хранения', icon: 'lucide:warehouse' },
  { key: 'maintenance', label: 'Виды обслуживания', icon: 'lucide:gauge' },
] as const;
export type OintoDictionaryKind = typeof OINTO_DICTIONARY_TABS[number]['key'];
export const OINTO_LOCATION_KINDS = [
  { value: 'WAREHOUSE', label: 'Склад' }, { value: 'BUILDING', label: 'Здание' },
  { value: 'ROOM', label: 'Помещение' }, { value: 'RACK', label: 'Стеллаж / ячейка' },
  { value: 'VEHICLE', label: 'Транспорт / мобильный комплекс' }, { value: 'OTHER', label: 'Иное' },
] as const;
export type OintoLocationKind = typeof OINTO_LOCATION_KINDS[number]['value'];
export type OintoTrackingMode = 'SERIAL' | 'QUANTITY';
export interface OintoDictionaryRow {
  id: number; code: string; name: string; isActive: boolean; version: number;
  symbol?: string; decimalPlaces?: number; kind?: OintoLocationKind; parentId?: number | null; parentName?: string | null;
  shortName?: string | null; typeId?: number; unitId?: number; typeName?: string; unitName?: string;
  trackingMode?: OintoTrackingMode; manufacturerId?: number | null; manufacturerName?: string | null; model?: string | null;
}
export interface OintoDictionaryList { data: OintoDictionaryRow[]; total: number; page: number; pageSize: number }
export interface OintoReference { id: number; name: string; code?: string; isActive: boolean }
export interface OintoDictionaryInput { code: string; name: string; isActive: boolean; version?: number; symbol?: string; decimalPlaces?: number; kind?: OintoLocationKind; parentId?: number | null; shortName?: string | null; typeId?: number; unitId?: number; trackingMode?: OintoTrackingMode; manufacturerId?: number | null; model?: string | null }
