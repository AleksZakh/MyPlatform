/** Subdivisions of the existing roads cache. No change to directory authorization. */
export const ROAD_ORGANIZATIONS = [
 {id:'roads',label:'Автодор-Платные дороги',domain:'avtodor-tr'},
 {id:'telecom',label:'Автодор-Телеком',domain:'avtodortelecom'},
 {id:'procurement',label:'Автодор-Закупки',domain:'avtodor-zakupki'},
 {id:'project-management',label:'Автодор-Управление проектами',domain:'avtodor-pm'},
 {id:'construction',label:'СК Автодор',domain:'skavtodor'},
 {id:'invest',label:'Автодор-Инвест',domain:'avtodor-invest'},
 {id:'other',label:'Другие общества / без домена',domain:null},
] as const;
export type RoadOrganization=(typeof ROAD_ORGANIZATIONS)[number]['id'];
export function roadOrganizationOf(email:string|null|undefined):RoadOrganization{
 const value=(email||'').trim().toLowerCase();
 // Compare the complete domain, not a substring of the address. The listed
 // prefixes represent the corporate .ru/.com domains (and bare AD labels).
 const match=/^[^@\s]+@([a-z0-9-]+)(?:\.(?:ru|com))?$/.exec(value);
 return ROAD_ORGANIZATIONS.find(o=>o.domain!==null&&o.domain===match?.[1])?.id??'other';
}
