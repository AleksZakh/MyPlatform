export const OBJECT_STATUSES={EMPTY:'Нет работ',TODO:'Запланирован',IN_PROGRESS:'В работе',REVIEW:'На проверке',BLOCKED:'Требует внимания',DONE:'Выполнен',CANCELLED:'Отменён'} as const;
export type ObjectStatus=keyof typeof OBJECT_STATUSES;
export const OBJECT_STATUS_COLORS:Record<ObjectStatus,string>={EMPTY:'#94a3b8',TODO:'#64748b',IN_PROGRESS:'#3b82f6',REVIEW:'#a855f7',BLOCKED:'#f59e0b',DONE:'#16a34a',CANCELLED:'#9ca3af'};
export type WorkCounts={todo:number;active:number;review:number;done:number;cancelled:number;blocked:number};
export const emptyWorkCounts=():WorkCounts=>({todo:0,active:0,review:0,done:0,cancelled:0,blocked:0});
export function objectStatus(c:WorkCounts):ObjectStatus{
 const total=c.todo+c.active+c.review+c.done;
 if(!total)return c.cancelled?'CANCELLED':'EMPTY';
 if(c.blocked)return 'BLOCKED';
 if(c.active)return 'IN_PROGRESS';
 if(c.review)return 'REVIEW';
 if(c.done===total)return 'DONE';
 if(c.done)return 'IN_PROGRESS';
 return 'TODO';
}
export function parseObjectStatus(value:unknown):ObjectStatus|''{return typeof value==='string'&&Object.hasOwn(OBJECT_STATUSES,value)?value as ObjectStatus:'';}

export type ObjectProgress={total:number;done:number;active:number;review:number;todo:number;cancelled:number;percent:number};
export function objectProgress(c:WorkCounts):ObjectProgress{
 const total=c.todo+c.active+c.review+c.done;
 return {total,done:c.done,active:c.active,review:c.review,todo:c.todo,cancelled:c.cancelled,percent:total?Math.floor(100*c.done/total):0};
}
