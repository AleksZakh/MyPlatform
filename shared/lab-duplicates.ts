export const directories={
  objects:'Объекты',locations:'Места отбора',materials:'Материалы',organizations:'Организации',
  plps:'ПЛП',inspectors:'Инспекторы',types:'Коды документов',contracts:'Договоры',layers:'Слои / конструктивы'
} as const
export type Directory=keyof typeof directories
export interface Entry {
  id:number
  name:string
  active:boolean
  detail?:string
  note?:string
  aliases?:string[]
}
export interface Decision {id:number;keep:number;name:string}
export interface Conflict {id:number;source:number;name:string;note:string;active:boolean;count:number}
export interface Selection {
  decisions?:Decision[]
  kind:Directory
  anchor:number
  ids:number[]
  target:number
}
export interface Link {source:number;label:string;description:string}
export interface Section {name:string;rows:Link[]}
export interface Preview {
  sections:Section[]
  warnings:string[]
  blocks:string[]
  entries:Entry[]
  token:string
  expires:number
  changes:number
  conflicts:Conflict[][]
}
export const entryCode=(id:number)=>id<0?'РВК '+(-id):'№ '+id
export const phrase=(id:number)=>'ОБЪЕДИНИТЬ '+(id<0?'РВК '+(-id):id)
export const isDirectory=(v:unknown):v is Directory=>typeof v==='string'&&Object.prototype.hasOwnProperty.call(directories,v)
export const maxEntries=50

// Keep digits, kilometre boundaries, stage numbers and road codes significant.
export function normalizedName(s:string) {
  return s.normalize('NFKC').toLocaleLowerCase('ru').replace(/ё/g,'е')
    .replace(/[‐‑‒–—−]/gu,'-').replace(/[«»„“”"'’`]/gu,'')
    .replace(/\s*([+\/.,-])\s*/gu,'$1').replace(/\s+/gu,' ').trim()
}
function keys(item:Entry,kind:Directory){
  return new Set([item.name,...(kind==='objects'?[item.detail||'']:[]),...(item.aliases||[])]
    .map(normalizedName).filter(s=>/[\p{L}\p{N}]/u.test(s)))
}
export function matches(all:Entry[],anchor:Entry,kind:Directory){
  const values=keys(anchor,kind)
  const hits=new Map<number,string>()
  for(const row of all){
    if(row.id===anchor.id)continue
    if(![...keys(row,kind)].some(k=>values.has(k)))continue
    hits.set(row.id,row.name===anchor.name?'Точное совпадение':
      normalizedName(row.name)===normalizedName(anchor.name)?'Совпадает написание':'Другое название')
  }
  return hits
}
