import { REVIEWED_DOCUMENTS_RESOURCE } from '../lab-reviewed-documents/catalog';
import {ACCESS_ACTIONS,type AccessRow,type AccessChange,type AccessSnapshot,type AccessSubjectKind,type AccessActionName} from '../types/access-management';
export const accessScopes=[{key:'lab',name:'Лабораторный контроль'},{key:'diagnostic',name:'Диагностика ИССО'},{key:'upts',name:'УПТС — земельно-кадастровые работы'},{key:'ointo',name:'ОИТО — Отдел инженерно-технического обеспечения'}] as const;
export type DepartmentScope=typeof accessScopes[number]['key'];
export type ScopeRights={view:boolean;create:boolean;update:boolean;delete:boolean;restore:boolean;manage:boolean};
export const liveCapabilities=[{key:'view',label:'Просмотр'},{key:'create',label:'Создание'},{key:'update',label:'Изменение'},{key:'delete',label:'Удаление'},{key:'restore',label:'Корзина / восстановление'},{key:'manage',label:'Администрирование отдела'}] as const;
export const liveRoles=[
 {key:'observer',label:'Наблюдатель',rights:{view:true,create:false,update:false,delete:false,restore:false,manage:false}},
 {key:'editor',label:'Редактор',rights:{view:true,create:true,update:true,delete:false,restore:false,manage:false}},
 {key:'moderator',label:'Модератор',rights:{view:true,create:true,update:true,delete:true,restore:false,manage:false}},
 {key:'admin',label:'Администратор подразделения',rights:{view:true,create:true,update:true,delete:true,restore:true,manage:true}},
] as const;
export interface ScopedSnapshot extends AccessSnapshot { denied:{resourceId:number;action:AccessActionName}[] }
export interface ScopeRequest {scope:DepartmentScope;kind:AccessSubjectKind;ids:number[];rights:ScopeRights;denied:AccessActionName[]|null}
export interface ScopePlan { subjects:{id:number;name:string;revision:string;changes:(AccessChange&{name:string})[];denialsBefore:ScopedSnapshot['denied'];denialsAfter:ScopedSnapshot['denied'];warnings:string[]}[];count:number }
export function isRrdResource(key:string){return key===REVIEWED_DOCUMENTS_RESOURCE||key.startsWith(REVIEWED_DOCUMENTS_RESOURCE+'.');}
export function scopeRows(rows:AccessRow[],scope:DepartmentScope){return rows.filter(r=>scope==='ointo'?isOitoKey(r.key):r.key.startsWith(scope+'.'));}
/** Explicit feature mapping: never accidentally grant a future administrative feature. */
export function desiredPermission(row:AccessRow,action:AccessActionName,rights:ScopeRights):boolean|null {
 if(isRrdResource(row.key))return null;
 if(row.key.startsWith('ointo.'))return oitoGrant(row.key,action,rights);
 if(row.type==='TABLE')return rights.view && rights[action.toLowerCase() as 'view'|'create'|'update'|'delete'];
 if(row.key.endsWith('.access-admin'))return ['VIEW','UPDATE'].includes(action)?rights.view&&rights.manage:null;
 if((row.key==='diagnostic.contracts.trash'||row.key==='upts.trash'))return action==='VIEW'?rights.view&&rights.restore:null;
 if((row.key==='lab.event-journal'||row.key==='upts.event-journal'))return action==='VIEW'?rights.view:null;
 if(row.key==='lab.incoming-control.edit-lock-override')return action==='UPDATE'?rights.view&&rights.manage:null;
 return null;
}
export function scopeChanges(rows:AccessRow[],rights:ScopeRights):AccessChange[]{
 const changes:AccessChange[]=[];
 for(const row of rows)for(const action of ACCESS_ACTIONS){
  const target=desiredPermission(row,action,rights);
  if(target===null)continue;
  // Disabled resources can only lose existing grants, not gain them.
  const granted=row.isActive&&target;
  if(granted!==row.actions[action].directGranted)changes.push({resourceId:row.id,action,granted});
 }
 return changes;
}
export function roleOf(snapshot:AccessSnapshot){
 if(snapshot.subject.isSystemAdmin)return 'Системный администратор';
 if(!snapshot.data.some(r=>ACCESS_ACTIONS.some(a=>r.actions[a].directGranted)))return 'Нет прямого назначения';
 if(snapshot.data.some(r=>ACCESS_ACTIONS.some(a=>r.actions[a].directGranted&&desiredPermission(r,a,{...liveRoles[0].rights})===null)))return 'Индивидуальный набор';
 return liveRoles.find(role=>scopeChanges(snapshot.data,{...role.rights}).length===0)?.label||'Индивидуальный набор';
}

export const oitoKeys = ['ointo.section','ointo.registry','ointo.dictionaries','ointo.access-admin'] as const
export const oitoActions: Record<typeof oitoKeys[number], readonly AccessActionName[]> = {
  'ointo.section': ['VIEW'],
  'ointo.registry': ['VIEW','CREATE','UPDATE'],
  'ointo.dictionaries': ['VIEW','CREATE','UPDATE'],
  'ointo.access-admin': ['VIEW','UPDATE'],
}
export function isOitoKey(key:string): key is typeof oitoKeys[number] {
  return Object.hasOwn(oitoActions,key)
}
export function oitoSupports(key:string, action:AccessActionName) {
  return isOitoKey(key) && oitoActions[key].includes(action)
}
export function oitoGrant(key:string, action:AccessActionName, rights:ScopeRights): boolean|null {
  if (!oitoSupports(key,action)) return null
  if (key === 'ointo.access-admin') return rights.view && rights.manage
  return rights.view && (action === 'VIEW' || (action === 'CREATE' ? rights.create : rights.update))
}
export function oitoSummary(data:AccessRow[], action:AccessActionName) {
  const section = data.find(r=>r.key==='ointo.section')
  if (!section?.isActive || !section.actions.VIEW.effectiveGranted) return 'Раздел закрыт'
  const rows = data.filter(r=>r.key==='ointo.registry'||r.key==='ointo.dictionaries')
  const allowed = rows.filter(r=>r.isActive && r.actions.VIEW.effectiveGranted && r.actions[action].effectiveGranted)
  if (!allowed.length) return 'Нет доступа'
  if (allowed.length===2) return 'Реестр и справочники'
  return allowed[0]?.key==='ointo.registry' ? 'Реестр' : 'Справочники'
}
