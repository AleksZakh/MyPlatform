export const HISTORY_STATES = {
 RESULT_RECORDED:'Результат зафиксирован',
 COMPLETION_REPORTED:'Выполнение указано в Битрикс',
 REVIEW_REQUIRED:'Требует уточнения',
} as const;
export type HistoryState=keyof typeof HISTORY_STATES;
export type HistoryAssignment={id:string;role:string;userId:number|null;candidateName?:string|null;user?:{fullName?:string|null;login?:string|null;status:string;deletedAt:string|null}|null};
export type HistoryWork={
 id:string;title:string;historicalState:HistoryState;reportedCompletionDate:string|null;assigneeId:number|null;
 snapshot:{externalId:string;sourceContext:Record<string,string>;sourceStage:string;definition:{id:number;name:string;version:number}|null;libraryMode:string;
  events:{id:string;eventType:string;sourceField:string;occurredOn:string}[];
  documents:{id:string;kind:string;title:string;number?:string|null;documentDate?:string|null}[];
  submissions:{id:string;kind:string;number?:string|null;recipient?:string|null;submittedOn?:string|null}[];
  specificAssignments:HistoryAssignment[];generalAssignments:HistoryAssignment[];sourceEventDates:string[];reasons:string[]};
 resources:{id:string;sourceField:string;file:{id:string;name:string;documentType:string|null;size:number}|null}[];
};
export type ObjectHistory={projectId:number;items:HistoryWork[]};
export const historyPerson=(a:HistoryAssignment)=>a.candidateName||a.user?.fullName||a.user?.login||(a.userId?'Сотрудник #'+a.userId:'Не указан');
export const HISTORY_ROLES:Record<string,string>={ENGINEER:'Кадастровый инженер объекта',SOURCE_RESPONSIBLE:'Ответственный в Битрикс',SCHEME_ENGINEER:'Инженер по схеме КПТ',OPINION_ENGINEER:'Инженер по ЗКИ',BOUNDARY_ENGINEER:'Инженер по ОМГ',REGISTRATION_ENGINEER:'Инженер по регистрации прав',INVENTORY_ENGINEER:'Инженер по инвентаризации',PLANNING_ENGINEER:'Инженер по ПМТ'};
