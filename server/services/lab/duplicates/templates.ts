import type {Entry,Selection} from '~~/shared/lab-duplicates'
import type {DB} from './catalog'

type JsonObj=Record<string,unknown>
function record(v:unknown):v is JsonObj {return !!v&&typeof v==='object'&&!Array.isArray(v)}
export type TemplateChange={table:'РВК'|'РРД';id:number;stamp:Date|null;data:JsonObj;source:number}

/** Only explicit references and exact selections. Free-form search strings are user text. */
export async function templateChanges(db:DB,s:Selection,entries:Entry[],keep:Entry,locations:{name:string;id:number;testObject:{name:string}}[]){
  const out:TemplateChange[]=[]
  const others=entries.filter(e=>e.id!==s.target)
  const field=({inspectors:'sProvaider',locations:'sPlace',objects:'objName',materials:'materialName',plps:'plp'} as Record<string,string>)[s.kind]
  if(field){
    const byName=new Map(others.map(e=>[e.name,e.id]))
    for(const t of await db.filterTemplate.findMany({orderBy:{id:'asc'},select:{id:true,filters:true,editedAt:true}})){
      if(!record(t.filters))continue
      const data:JsonObj={...t.filters},old=data[field]
      const source=Array.isArray(old)?old.find(n=>byName.has(n)):
        Array.isArray(data.exactFields)&&data.exactFields.includes(field)?old:null
      if(s.kind==='objects'&&Array.isArray(data.sPlace)){
        const scoped=Array.isArray(data.exactFields)&&data.exactFields.includes('objName')
        const places=data.sPlace as unknown[]
        let hit=0
        const names=new Set(places)
        for(const place of locations){
          if(!places.includes(place.name)||(scoped&&place.testObject.name!==data.objName))continue
          const d=s.decisions?.find(x=>x.id===place.id)
          const finalName=s.decisions?.find(x=>x.id===d?.keep)?.name
          if(finalName&&finalName!==place.name){
            if(scoped)names.delete(place.name)
            names.add(finalName)
            hit=entries.find(e=>e.name===place.testObject.name)?.id||keep.id
          }
        }
        if(hit){
          data.sPlace=[...names]
          if(typeof source==='string'&&byName.has(source))data.objName=keep.name
          out.push({table:'РВК',id:t.id,stamp:t.editedAt,data,source:hit})
          continue
        }
      }
      if(s.kind==='locations'&&Array.isArray(old)){
        const parent=locations[0]?.testObject.name
        if(Array.isArray(data.exactFields)&&data.exactFields.includes('objName')){
          if(parent!==data.objName)continue
        }else if(source){
          data[field]=[...new Set([...old,keep.name])]
          if(old.length!==(data[field] as unknown[]).length)out.push({table:'РВК',id:t.id,stamp:t.editedAt,data,source:byName.get(source)!})
          continue
        }
      }
      if(typeof source!=='string'||!byName.has(source))continue
      data[field]=Array.isArray(old)?[...new Set(old.map(x=>byName.has(x)?keep.name:x))]:keep.name
      out.push({table:'РВК',id:t.id,stamp:t.editedAt,data,source:byName.get(source)!})
    }
  }
  if(s.kind==='plps'||s.target<0)return out
  const keys=({types:['code'],objects:['object'],organizations:['supplier','contractor','manufacturers'],materials:['materials'],contracts:['basis'],layers:['layer']} as Record<string,string[]>)[s.kind]||[]
  for(const t of await db.rrdFilterTemplate.findMany({orderBy:{id:'asc'},select:{id:true,data:true,updatedAt:true}})){
    if(!record(t.data)||!record(t.data.choices)||!record(t.data.filters))continue
    const choices={...t.data.choices},filters={...t.data.filters}
    const data:JsonObj={...t.data,choices,filters}
    let source=0
    for(const k of keys){
      const old=others.find(r=>r.id>0&&choices[k]==='id:'+r.id)
      if(old){
        source=old.id
        choices[k]='id:'+keep.id
        filters[k]=s.kind==='types'?keep.detail+' — '+keep.name:s.kind==='contracts'&&keep.detail?keep.name+' — '+keep.detail:keep.name
      }
    }
    if(s.kind==='materials'&&typeof filters.materialIds==='string'&&Array.isArray(data.materials)){
      const map=new Map<string,unknown>()
      const labels=data.materials
      filters.materialIds.split(',').forEach((v,i)=>{
        const old=others.find(e=>String(e.id)===v)
        if(old)source=old.id
        const key=old?String(keep.id):v
        map.set(key,key===String(keep.id)?keep.name:labels[i])
      })
      if(source){filters.materialIds=[...map.keys()].join(',');data.materials=[...map.values()]}
    }
    if(source)out.push({table:'РРД',id:t.id,stamp:t.updatedAt,data,source})
  }
  return out
}
