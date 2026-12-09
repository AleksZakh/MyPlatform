import type { WorkProjectDTO, WorkTaskDTO } from './work';
export const UPTS_TYPES = {
  LAND: 'Оформление территории',
  CONSTRUCTION: 'Подготовка строительства',
  RIGHTS: 'Оформление прав',
  OTHER: 'Иной проект',
} as const;
export const UPTS_STATUSES = {
  INTAKE: 'Входящие',
  ACTIVE: 'В работе',
  REVIEW: 'На проверке',
  HANDOVER: 'Передача материалов',
  DONE: 'Завершён',
} as const;
export const UPTS_READINESS = {
  UNKNOWN: 'Не оценено',
  TODO: 'Не начато',
  ACTIVE: 'В работе',
  BLOCKED: 'Требует внимания',
  DONE: 'Готово',
  NA: 'Не требуется',
} as const;
export const UPTS_AXES = {
  cadastral: 'Кадастровый учёт',
  rights: 'Оформление прав',
  restrictions: 'Ограничения',
  documents: 'Документы',
  handover: 'Передача строителям',
} as const;
export type Readiness = keyof typeof UPTS_READINESS;
export type UptsObjectLink = {
  caseCount?: number;
  id: number;
  projectId: number;
  objectId: number;
  object: {
    id: number;
    name: string;
    cadastralNumber: string | null;
    address: string;
  };
  goal: string;
  note: string;
  version: number;
} & Record<keyof typeof UPTS_AXES, Readiness>;
export type UptsContractDTO = {
  author?: import('./work').WorkUser|null;
  upcomingWorks?: {id:number;title:string;status?:'TODO'|'IN_PROGRESS';dueDate:string|null}[];
  workProgress?: import('../utils/upts-object-status').ObjectProgress;
  objectStatus?: import('../utils/upts-object-status').ObjectStatus;
  documentTypes?:string[];
  createdAt?:string|null;
  objectDetails?: import("./upts-object").UptsObjectDetails;
  id: number;
  projectId: number;
  number: string;
  name: string;
  color?: string | null;
  contractType?: import('./upts-library').UptsContractType | null;
  counterparty: string;
  signedDate: string | null;
  dueDate: string | null;
  version: number;
};
export type UptsProjectDTO = WorkProjectDTO & {
  upts: {
    projectType: keyof typeof UPTS_TYPES;
    status: keyof typeof UPTS_STATUSES;
    basis: string;
    initiator: string;
    receivedDate: string | null;
    completionNote: string;
    isDemo: boolean;
    objects: UptsObjectLink[];
    contracts: UptsContractDTO[];
  };
};
export type UptsTaskSummary = ReturnType<typeof import('../utils/upts').taskSummary>;
export type UptsSnapshot = {
  screen?:{objectIds?:number[];readiness?:Record<number,{total:number;cadastral:number;rights:number;restrictions:number;documents:number;handover:number}>;section:string;objectTotal:number;summary:UptsTaskSummary;employees:(UptsTaskSummary&{user:import('./work').WorkUser;projects:number})[];attentionIds:number[];nearestIds:number[];projectStats:Record<number,UptsTaskSummary&{contracts:number;objects:number}>;page:{total:number;page:number;pageSize:number}};
  registry?:{total:number;page:number;pageSize:number;ids?:number[]};
  projects: UptsProjectDTO[];
  tasks: WorkTaskDTO[];
  today: string;
};
export const UPTS_TEMPLATES = {
  LAND: [
    'Проверить исходные материалы',
    'Уточнить границы и исходные сведения',
    'Подготовить кадастровые материалы',
    'Подготовить документы для оформления прав',
    'Проверить ограничения',
    'Собрать комплект для передачи',
  ],
  CONSTRUCTION: [
    'Проверить задание на подготовку территории',
    'Определить перечень объектов',
    'Проверить права и ограничения',
    'Согласовать состав материалов',
    'Подготовить передачу строителям',
  ],
  RIGHTS: [
    'Изучить основания оформления прав',
    'Собрать исходные документы',
    'Подготовить комплект для подачи',
    'Проверить результат оформления',
  ],
  OTHER: ['Уточнить задание', 'Подготовить материалы', 'Проверить результат'],
} as const;
