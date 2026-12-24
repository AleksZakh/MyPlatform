export const reportGroups={month:'По месяцам',types:'Коды документов',materials:'Материалы',manufacturers:'Производители',objects:'Объекты',contracts:'Договоры',reviewers:'Исполнители',suppliers:'Поставщики смеси',contractors:'Подрядчики'} as const;
export type ReportGroupKey=keyof typeof reportGroups;
export type ReportPeriod={dateFrom:string;dateTo:string};
export type ReportGroupRow={key:string;name:string;documents:number;recommended:number;notRecommended:number;components:number};
export type ReviewReport={period:ReportPeriod;totals:Pick<ReportGroupRow,'documents'|'recommended'|'notRecommended'>;groups:Record<ReportGroupKey,ReportGroupRow[]>};
export function defaultReportPeriod(now=new Date()):ReportPeriod {
  const year=new Intl.DateTimeFormat('en',{timeZone:'Europe/Moscow',year:'numeric'}).format(now);
  return {dateFrom:`${year}-01-01`,dateTo:`${year}-12-31`};
}
export const reportDate=(v:string)=>v.split('-').reverse().join('.');
