import {emptyRegistryFilters,registryChoiceFields,type RegistryChoices,type RegistryFilters} from './registry'
export type FilterDraft = { filters:RegistryFilters;choices:RegistryChoices;materials:string[] }
export type FilterTemplate = FilterDraft & { id:number;name:string;mine:boolean;isDefault:boolean;shared:boolean }
export function cleanDraft(raw:unknown,full:boolean):FilterDraft {
  const input=raw as FilterDraft
  const filters=emptyRegistryFilters(),choices:RegistryChoices={}
  if(!input?.filters || !input.choices || !Array.isArray(input.materials))throw Error('Неверный формат фильтра')
  const read=(v:unknown)=>{
    if(v===undefined)return ''
    if(typeof v!=='string'||v.length>3000||v.includes('\0'))throw Error('Неверное значение фильтра')
    return v
  }
  for(const k of Object.keys(filters) as (keyof RegistryFilters)[]) {
    if(k!=='search' && (full || !['materials','manufacturers'].includes(k)))filters[k]=read(input.filters[k])
  }
  for(const k of registryChoiceFields){
    if(!full&&['materials','manufacturers'].includes(k))continue
    const value=read(input.choices[k])
    if(value)choices[k]=value
  }
  const materials=full?input.materials.map(read):[]
  if(full && input.filters.materialIds)filters.materialIds=read(input.filters.materialIds)
  if(materials.length!==(filters.materialIds?.split(',').length||0))throw Error('Уточните выбор материалов')
  return {filters,choices,materials}
}
