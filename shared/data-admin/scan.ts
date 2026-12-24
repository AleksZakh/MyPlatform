import {compare,dictionary,grams,prepare,type Prepared} from './matcher'
import {pairId,type Job,type Group,type Result} from './types'

// Exclusions and conflicts are pair decisions. Each edge shown in a group must
// survive them, including the edge between two non-anchor members.
export function scan(job:Job,progress:(p:number,status:string)=>void=()=>{}):Result{
  const {cards,options:o,kind}=job
  const dict=dictionary(job.rules),ignored=new Set<string>(),split=new Set<string>()
  for(const x of job.exclusions)if(!x.stale){
    ignored.add(pairId(x.a,x.b));split.add(x.a);split.add(x.b)
  }
  const buckets=new Map<string,{ref:Prepared;ids:string[]}>()
  for(const [i,row] of cards.entries()){
    if(!(i%250))progress(Math.floor(20*i/cards.length),'Подготовка названий')
    const entry=prepare(row,kind,dict,o)
    if(!entry.names.length)continue
    const key=JSON.stringify([entry.names.map(v=>v.key),entry.facts,split.has(row.id)?row.id:null])
    const existing=buckets.get(key)
    if(existing)existing.ids.push(row.id)
    else buckets.set(key,{ref:entry,ids:[row.id]})
  }
  const rows=[...buckets.values()]
  const index=new Map<string,number[]>()
  function keys(r:Prepared){
    const k=new Set<string>()
    const road=r.facts['Дорога']
    if(road&&r.facts['Начало участка']&&r.facts['Конец участка']&&o.partial&&o.mode!=='exact')
      k.add('=route:'+JSON.stringify([road,r.facts['Начало участка'],r.facts['Конец участка']]))
    for(const v of r.names){
      k.add('='+v.key)
      if(o.mode==='exact')continue
      k.add('='+v.text)
      if(o.conflicts)k.add('p'+v.text.replace(/\d+/g,'#'))
      if(o.reorder)k.add('='+v.bag)
      for(const s of v.tokens)k.add('w'+s)
      for(const g of v.grams)k.add('g'+g)
      if(o.typos&&v.used.length)for(const g of grams(v.original))k.add('g'+g)
      if(o.typos)for(const w of v.tokens)if(w.length>=4&&w.length<=24&&!/\d/u.test(w))
        for(let j=0;j<w.length;j++)k.add('~'+w.slice(0,j)+w.slice(j+1))
    }
    return k
  }
  const indexed=rows.map(({ref},i)=>{
    const set=keys(ref)
    for(const key of set){
      let list=index.get(key)
      if(!list){list=[];index.set(key,list)}
      list.push(i)
    }
    return set
  })
  type Edge={i:number;j:number;score:number;conflict:boolean;label:string}
  let hidden=0,shortlist=false,examined=0
  const adjacency=new Map<number,Map<number,Edge>>()
  const edges:Edge[]=[]
  const connect=(i:number,j:number,e:Edge)=>{
    let node=adjacency.get(i)
    if(!node){node=new Map();adjacency.set(i,node)}
    node.set(j,e)
  }
  // High frequency trigrams cannot be allowed to generate all N*(N-1)/2 pairs.
  // Exact name buckets always bypass the approximate candidate budget.
  const frequency=Math.max(96,Math.min(450,Math.ceil(rows.length*.035)))
  for(const [i,{ref:a,ids}] of rows.entries()){
    if(!(i%50))progress(20+Math.floor(72*i/rows.length),'Сопоставление карточек')
    const weights=new Map<number,number>(),certain=new Set<number>()
    for(const key of indexed[i]!){
      const list=index.get(key)!
      if(key[0]==='='){
        for(const j of list)if(j>i)certain.add(j)
        continue
      }
      if(list.length>frequency){shortlist=true;continue}
      const w=(key[0]==='g'?1:4)/Math.log2(list.length+1)
      for(const j of list)if(j>i)weights.set(j,(weights.get(j)||0)+w)
    }
    if(rows.length<=100&&o.mode!=='exact')for(let j=i+1;j<rows.length;j++)certain.add(j)
    if(weights.size>64)shortlist=true
    const sampled=[...weights].sort((a,b)=>b[1]-a[1]).slice(0,64)
    for(const [j] of sampled)certain.add(j)
    for(const j of certain){
      if(++examined>5000000)throw Error('Слишком много комбинаций. Выберите более точное поле для сравнения.')
      const b=rows[j]!
      if(ignored.has(pairId(a.id,b.ref.id)))continue
      const hit=compare(a,b.ref,kind,o)
      if(!hit.score||hit.score<o.threshold||o.mode==='similar'&&hit.exact)continue
      const conflict=hit.differences.length>0
      if(conflict&&!o.conflicts){hidden+=ids.length*b.ids.length;continue}
      const e={i,j,score:hit.score,conflict,label:hit.left}
      if(edges.length>=150000)throw Error('Слишком много пар. Поднимите порог сходства или выберите более точное поле.')
      edges.push(e);connect(i,j,e);connect(j,i,e)
    }
  }
  progress(93,'Формирование групп')
  const groups:Group[]=[],covered=new Set<Edge>(),included=new Set<number>()
  edges.sort((a,b)=>Number(a.conflict)-Number(b.conflict)||b.score-a.score||a.i-b.i||a.j-b.j)
  for(const e of edges){
    if(covered.has(e))continue
    const parts=[e.i,e.j]
    covered.add(e)
    let score=e.score
    if(!e.conflict){
      for(const [j,first] of adjacency.get(e.i)!){
        if(first.conflict||covered.has(first)||j===e.j)continue
        const pairs=parts.map(i=>adjacency.get(i)?.get(j))
        if(pairs.some(p=>!p||p.conflict||p.score!==e.score&&e.score===100))continue
        for(const p of pairs){covered.add(p!);score=Math.min(score,p!.score)}
        parts.push(j)
      }
    }
    if(score===100&&!e.conflict)for(const i of parts)included.add(i)
    groups.push({ids:parts.flatMap(i=>rows[i]!.ids),score,exact:score===100,conflict:e.conflict,label:e.label})
  }
  if(o.mode!=='similar')rows.forEach(({ids,ref},i)=>{
    if(ids.length>1&&!included.has(i))groups.push({ids,score:100,exact:true,conflict:false,label:ref.names[0]!.raw})
  })
  const collate=new Intl.Collator('ru',{numeric:true}).compare
  groups.sort((a,b)=>Number(a.conflict)-Number(b.conflict)||b.score-a.score||b.ids.length-a.ids.length||collate(a.label,b.label))
  progress(100,'Готово')
  return {groups,hidden,shortlist}
}
