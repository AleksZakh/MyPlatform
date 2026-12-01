export const OBJECT_STATUSES={EMPTY:'Нет работ',TODO:'Запланирован',IN_PROGRESS:'В работе',REVIEW:'На проверке',BLOCKED:'Требует внимания',DONE:'Выполнен',CANCELLED:'Отменён'} as const;
export type ObjectStatus=keyof typeof OBJECT_STATUSES;
export const OBJECT_STATUS_COLORS:Record<ObjectStatus,string>={EMPTY:'#a8b3bf',TODO:'#8996a6',IN_PROGRESS:'#799ab8',REVIEW:'#a18db6',BLOCKED:'#c1a16b',DONE:'#7fa58d',CANCELLED:'#a4a7ad'};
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

export const OBJECT_STATUS_TINTS:Record<ObjectStatus,string>={EMPTY:'#f5f6f7',TODO:'#f1f3f6',IN_PROGRESS:'#edf3f8',REVIEW:'#f3eff7',BLOCKED:'#f8f3e9',DONE:'#edf5ef',CANCELLED:'#f2f2f3'};
export const OBJECT_STATUS_DARK_TINTS:Record<ObjectStatus,string>={EMPTY:'#303b47',TODO:'#323f4e',IN_PROGRESS:'#2f4355',REVIEW:'#403b4d',BLOCKED:'#494337',DONE:'#31483f',CANCELLED:'#3c3e43'};
