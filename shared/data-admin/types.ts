import type { Directory } from '../lab-duplicates'
export type Profile = Directory | 'general'
export interface Source {
  key:string
  unit:string
  label:string
  field:string
  kind:Profile
  links?:LinkScope
  merge?:Directory
}
export interface Card {
  id:string
  name:string
  version?:string
  aliases:string[]
  active:boolean
  detail:string
  pins:Record<string,string>
}
export type Rule={id:number;scope:string;term:string;expansion:string;revision:number}
export type Ignore={id:number;a:string;b:string;login:string;changedAt:string;revision:number;stale:boolean}
export type Snapshot={cards:Card[];rules:Rule[];exclusions:Ignore[]}
export interface Options {
  mode:'all'|'exact'|'similar'
  threshold:number
  abbreviations:boolean
  reorder:boolean
  partial:boolean
  typos:boolean
  conflicts:boolean
}
export const defaults:Options={mode:'all',threshold:85,abbreviations:true,reorder:true,partial:true,typos:true,conflicts:false}
export type Job=Snapshot & {kind:Profile;options:Options}
export interface Match {
  a:string;b:string;score:number;exact:boolean
  why:string[];differences:string[];common:string[]
  left:string;right:string
}
export interface Group {ids:string[];score:number;exact:boolean;conflict:boolean;label:string}
export interface Result {groups:Group[];hidden:number;shortlist:boolean}
export type Update={progress:number;status:string}|{result:Result}|{error:string}
export const pairId=(a:string,b:string)=>JSON.stringify(a<b?[a,b]:[b,a])
export const formatId=(id:string)=>/^-[0-9]+$/.test(id)?'РВК '+id.slice(1):'№ '+id
export interface LinkTarget {key:string;unit:string;label:string}
export interface LinkScope {auto:boolean;targets:LinkTarget[]}
export interface LinkCount extends LinkTarget {left:number;right:number}
