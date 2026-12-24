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
// Both search modes use exactly the same names. A code, role or parent label is not a name.
function namesOf(item:Entry,kind:Directory){
  const names=new Map<string,string>()
  for(const raw of [item.name,...(kind==='objects'?[item.detail||'']:[]),...(item.aliases||[])]){
    const key=normalizedName(raw)
    if(/[\p{L}\p{N}]/u.test(key)&&!names.has(key))names.set(key,raw.trim())
  }
  return names
}

export interface DuplicateGroup {
  id:string
  names:string[]
  entries:Entry[]
  reason:string
}

const compareNames=new Intl.Collator('ru',{numeric:true}).compare
export function duplicateGroups(all:Entry[],kind:Directory):DuplicateGroup[]{
  // A shared alias is evidence only for that bucket. Do not union overlapping buckets.
  const buckets=new Map<string,{name:string;entries:Entry[]}>()
  const seen=new Set<number>()
  for(const row of all){
    if(seen.has(row.id))continue
    seen.add(row.id)
    for(const [key,name] of namesOf(row,kind)){
      const bucket=buckets.get(key)
      if(bucket)bucket.entries.push(row)
      else buckets.set(key,{name,entries:[row]})
    }
  }
  const groups=new Map<string,DuplicateGroup>()
  for(const [key,{name,entries}] of buckets){
    if(entries.length<2)continue
    const id=entries.map(e=>e.id).sort((a,b)=>a-b).join(',')
    const old=groups.get(id)
    const primary=entries.every(e=>normalizedName(e.name)===key)
    // Keep every common name, with the main one first, when the membership is identical.
    if(old&&!primary){old.names.push(name);continue}
    const reason=primary
      ?(entries.every(e=>e.name===entries[0]!.name)?'Точное совпадение':'Различается написание')
      :(kind==='objects'?'По полному названию':'По варианту названия')
    groups.set(id,{id,entries,names:[name,...(old?.names||[])],reason})
  }
  return [...groups.values()].sort((a,b)=>b.entries.length-a.entries.length||
    compareNames(a.names[0]!,b.names[0]!)||compareNames(a.id,b.id))
}

// A query narrows the list of groups, never the set of members of a matching group.
export function filterGroups(groups:DuplicateGroup[],text:string){
  const q=normalizedName(text)
  if(!q)return groups
  const cache=new Map<number,boolean>()
  return groups.filter(g=>g.entries.some(e=>{
    if(!cache.has(e.id)){
      cache.set(e.id,[String(e.id),entryCode(e.id),e.name,e.detail||'',...(e.aliases||[])]
        .some(v=>normalizedName(v).includes(q)))
    }
    return cache.get(e.id)
  }))
}

export function matches(all:Entry[],anchor:Entry,kind:Directory){
  const values=namesOf(anchor,kind)
  const hits=new Map<number,string>()
  for(const row of all){
    if(row.id===anchor.id)continue
    if(![...namesOf(row,kind).keys()].some(k=>values.has(k)))continue
    hits.set(row.id,row.name===anchor.name?'Точное совпадение':
      normalizedName(row.name)===normalizedName(anchor.name)?'Совпадает написание':'Другое название')
  }
  return hits
}
