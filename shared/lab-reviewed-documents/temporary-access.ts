import { REVIEWED_DOCUMENTS_RESOURCE as R, REVIEWED_DOCUMENTS_AUDIT_RESOURCE as A, REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE as D } from './catalog';
export const TEMPORARY_ACCESS_RESOURCE = `${R}.temporary-access`;
export const RRD_ADMIN_ACTIONS = [[R,'VIEW'],[R,'CREATE'],[R,'UPDATE'],[R,'DELETE'],[D,'VIEW'],[D,'CREATE'],[D,'UPDATE'],[A,'VIEW']] as const;
// Base registry VIEW/CREATE are always required, never supplied by a temporary grant.
export function temporaryAction(resource:string,action:string){return RRD_ADMIN_ACTIONS.some(([r,a])=>r===resource&&a===action)&&!(resource===R&&(action==='VIEW'||action==='CREATE'));}
export function moscowDay(now=new Date()):Date {
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const get=(t:string)=>parts.find(p=>p.type===t)!.value;
 return new Date(`${get('year')}-${get('month')}-${get('day')}T00:00:00.000Z`);
}
export const dayText=(d:Date)=>d.toISOString().slice(0,10);
export function parseDay(raw:unknown):Date {if(typeof raw!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(raw))throw Error('Укажите дату.');const d=new Date(`${raw}T00:00:00.000Z`);if(!Number.isFinite(+d)||dayText(d)!==raw||raw<'1900-01-01'||raw>'9999-12-31')throw Error('Некорректная дата.');return d;}
export function period(raw:unknown,today:Date,originalStart?:Date){const x=raw as Record<string,unknown>|null;const startsOn=parseDay(x?.startsOn),endsOn=parseDay(x?.endsOn);if(endsOn<startsOn||endsOn<today||(!originalStart&&startsOn<today)||(originalStart&&originalStart<=today&&+startsOn!==+originalStart)||(originalStart&&originalStart>today&&startsOn<today))throw Error('Проверьте период. Начало действующего замещения изменять нельзя; прошедшие даты не назначаются.');return {startsOn,endsOn};}
export function positiveId(v:unknown){if(typeof v!=='number'||!Number.isSafeInteger(v)||v<1||v>2147483647)throw Error('Некорректный идентификатор или версия.');return v;}
export function grantState(g:{startsOn:Date;endsOn:Date;revokedAt:Date|null},today:Date){return g.revokedAt?'REVOKED':g.endsOn<today?'EXPIRED':g.startsOn>today?'SCHEDULED':'ACTIVE';}
export type GrantState=ReturnType<typeof grantState>;
export interface TemporaryGrant {id:number;userId:number;userName:string;grantedById:number;issuerName:string;startsOn:string;endsOn:string;state:GrantState;version:number;revokedAt:string|null;expirationLoggedAt:string|null}

/** Same central OЛК roster criterion as reviewerOptions; stale/missing snapshots cannot elevate. */
export function currentCentralStaff(cache:{lastUpdated:string;users:{accountDisabled?:boolean;directoryObjectId?:string|null;department?:string|null}[]}|null,guid:string|null|undefined,now=Date.now()){
 if(!cache||!Number.isFinite(Date.parse(cache.lastUpdated))||now-Date.parse(cache.lastUpdated)>86400000||!guid)return false;
 const names=new Set(['олк','отдел лабораторного контроля','отдел лабораторного контроля (олк)','олк (отдел лабораторного контроля)']);
 return cache.users.some(u=>!u.accountDisabled&&u.directoryObjectId?.toLowerCase()===guid.toLowerCase()&&names.has((u.department||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('ru')));
}
