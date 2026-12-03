/** Shared, plain-text publication format and validation. No executable HTML. */
export const NEWS_CATEGORIES = {
  UPDATE: 'Обновления Space', COMPANY: 'Компания', ANNOUNCEMENT: 'Объявления',
  MAINTENANCE: 'Технические работы', IMPORTANT: 'Важное',
} as const;
export const NEWS_AUDIENCES = { EMPLOYEES: 'Сотрудники (AD)', ALL: 'Все пользователи Space, включая внешних', DEPARTMENT: 'Подразделение', SPACE_GROUP: 'Группы Space' } as const;
export const NEWS_STATUSES = { DRAFT: 'Черновик', PUBLISHED: 'Опубликовано', ARCHIVED: 'В архиве' } as const;
export type NewsCategory = keyof typeof NEWS_CATEGORIES;
export type NewsAudience = keyof typeof NEWS_AUDIENCES;
export type NewsStatus = keyof typeof NEWS_STATUSES;
export interface NewsInput {
  title: string; summary: string; body: string; category: NewsCategory;
  audience: NewsAudience; departmentId: number | null; groupIds: number[]; status: NewsStatus;
  publishAt: string | null; isPinned: boolean;
}
export interface NewsCard {
  id: number; title: string; summary: string; category: NewsCategory;
  publishAt: string; isPinned: boolean; isRead: boolean;
}
export interface NewsDetail extends NewsCard { body: string }
export interface NewsGroupOption { id: number; name: string; isActive: boolean }
export interface AdminNews extends NewsInput { id: number; revision: number; updatedAt: string; departmentName: string | null; groups: NewsGroupOption[] }
export interface NewsList { items: NewsCard[]; unread: number; page: number; total: number; pageSize: number }
export interface AdminNewsList { items: AdminNews[]; page: number; total: number; pageSize: number; departments: {id:number; name:string}[]; groups: NewsGroupOption[] }
const own = (obj: object, value: unknown) => typeof value === 'string' && Object.prototype.hasOwnProperty.call(obj, value);
export const isNewsCategory = (v:unknown): v is NewsCategory => own(NEWS_CATEGORIES,v);
export function positiveNewsId(value: unknown): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  if (!/^\d+$/.test(String(value))) return null;
  const id = Number(value); return Number.isSafeInteger(id) && id > 0 && id <= 2147483647 ? id : null;
}
export function newsPage(value:unknown):number { return Math.min(positiveNewsId(value) || 1, 100000); }
export function parseNewsInput(raw:unknown):NewsInput | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string,unknown>;
  const keys=['title','summary','body','category','audience','departmentId','groupIds','status','publishAt','isPinned'];
  if (Object.keys(r).some(k=>!keys.includes(k))) return null;
  if (typeof r.title!=='string'||typeof r.summary!=='string'||typeof r.body!=='string') return null;
  const title=r.title.trim(), summary=r.summary.trim(), body=r.body.trim();
  if (!title || title.length>180 || summary.length>500 || !body || body.length>12000 || /[\u0000]/.test(title+summary+body)) return null;
  if (!isNewsCategory(r.category)||!own(NEWS_AUDIENCES,r.audience)||!own(NEWS_STATUSES,r.status)||typeof r.isPinned!=='boolean') return null;
  if (r.audience==='DEPARTMENT' ? typeof r.departmentId!=='number'||positiveNewsId(r.departmentId)===null : r.departmentId!==null) return null;
  // Missing groupIds is compatible with the existing non-group publication format.
  const rawGroups = r.groupIds === undefined ? [] : r.groupIds;
  if (!Array.isArray(rawGroups) || rawGroups.length>1000 || rawGroups.some(id=>typeof id!=='number'||positiveNewsId(id)===null)) return null;
  const groupIds = [...new Set(rawGroups as number[])].sort((a,b)=>a-b);
  // Archived posts may be left without targets after a Space group is removed.
  if (r.audience==='SPACE_GROUP' ? (groupIds.length===0 && r.status!=='ARCHIVED') : groupIds.length!==0) return null;
  if (r.publishAt!==null && (typeof r.publishAt!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(r.publishAt)||!Number.isFinite(Date.parse(r.publishAt))||new Date(r.publishAt).toISOString()!==r.publishAt)) return null;
  return {title,summary,body,category:r.category,audience:r.audience as NewsAudience,departmentId:r.departmentId as number|null,groupIds,status:r.status as NewsStatus,publishAt:r.publishAt as string|null,isPinned:r.isPinned};
}
/** Explicit Moscow time, independent of browser/server timezone. */
export function parseNewsMoscowTime(value:string):string|null {
  const m=/^(\d{2})\.(\d{2})\.(\d{4})\s+(\d{2}):(\d{2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const [,d,mo,y,h,mi,s]=m.map(Number);
  if (y<2015||y>2100||mo<1||mo>12||d<1||d>31||h>23||mi>59||s>59) return null;
  const dt=new Date(Date.UTC(y,mo-1,d,h,mi,s));
  if (dt.getUTCFullYear()!==y||dt.getUTCMonth()!==mo-1||dt.getUTCDate()!==d) return null;
  return new Date(dt.getTime()-3*3600000).toISOString();
}
export function newsDate(value:string|null|undefined, withTime=false):string {
  if (!value || !Number.isFinite(Date.parse(value))) return '—';
  const dt=new Date(value);
  const date=new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'2-digit',month:'2-digit',year:'numeric'}).format(dt);
  const time=new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(dt);
  return withTime ? `${date} ${time}` : date;
}
/** Shared server query scope; missing or inactive department cannot widen the audience. */
export function visibleNewsWhere(actor:{authType:string;department?:{id:number;isActive:boolean}|null},now:Date) {
  const audiences: Array<{audience:string;departmentId?:number}>=[{audience:'ALL'}];
  if(actor.authType==='DOMAIN') {
    audiences.push({audience:'EMPLOYEES'});
    if(actor.department?.isActive) audiences.push({audience:'DEPARTMENT',departmentId:actor.department.id});
  }
  return {status:'PUBLISHED',publishAt:{lte:now},OR:audiences};
}
