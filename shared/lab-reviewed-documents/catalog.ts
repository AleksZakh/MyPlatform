/** RRD owns its domain; do not import diagnostic, UPTS or OINTO entities here. */
export const REVIEWED_DOCUMENTS_RESOURCE = 'lab.reviewed-documents';
export const REVIEWED_DOCUMENTS_TITLE = 'Реестр рассмотренной документации';
export const REVIEWED_DOCUMENTS_TAB = 'reviewedDocuments';
export const REVIEWED_DOCUMENTS_AUDIT_RESOURCE = 'lab.reviewed-documents.audit';
export const REVIEWED_DOCUMENTS_USAGE_TARGET = REVIEWED_DOCUMENTS_RESOURCE;

/** Initial list from Appendix 3. This is a seed specification, not a live dictionary. */
export const REVIEWED_DOCUMENT_TYPES = [
  { code: 'БСТ', name: 'Состав бетонной смеси' },
  { code: 'РАСТВ', name: 'Состав растворной смеси' },
  { code: 'ЦПС', name: 'Состав цементно-песчаной смеси' },
  { code: 'АБС', name: 'Состав асфальтобетонной смеси' },
  { code: 'ЩПС', name: 'Состав щебеночно-песчаной смеси' },
  { code: 'ТК', name: 'Технологическая карта' },
  { code: 'ТР', name: 'Технологический регламент' },
  { code: 'ППР', name: 'Проект производства работ' },
  { code: 'УГ', name: 'Состав укрепленного грунта' },
  { code: 'ОМС', name: 'Органоминеральная смесь' },
  { code: 'АГБС', name: 'Асфальтогранулобетонная смесь' },
  { code: 'РРК', name: 'Руководство по контролю качества работ' },
] as const;

export const REVIEWED_DOCUMENT_STATUSES = [
  { key: 'RECOMMENDED', label: 'Рекомендовано' },
  { key: 'NOT_RECOMMENDED', label: 'Не рекомендовано' },
] as const;

export const REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE = "lab.reviewed-documents.dictionaries";

/** Remaining permissions of the full RRD administrator after registry CRUD is verified. */
export const RRD_SERVICE_FIELD_ACTIONS = [
  [REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE,'VIEW'],
  [REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE,'CREATE'],
  [REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE,'UPDATE'],
  [REVIEWED_DOCUMENTS_AUDIT_RESOURCE,'VIEW'],
] as const;
