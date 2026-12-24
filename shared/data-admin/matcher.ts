// Pure comparison code shared by the worker and the pair inspector.
import {normalizedName} from '../lab-duplicates'
import {dictionaryKey,letters} from './words'
import type {Card,Profile,Rule,Options,Match} from './types'

type Facts=Record<string,string>
const iso=(s:string)=>s.toUpperCase().replace(/[АВЕКМНОРСТХУ]/gu,c=>'ABEKMHOPCTXY'['АВЕКМНОРСТХУ'.indexOf(c)]!)
const numeral=(s:string)=>String(['','i','ii','iii','iv','v','vi','vii','viii','ix','x','xi','xii'].indexOf(s)>0?
  ['','i','ii','iii','iv','v','vi','vii','viii','ix','x','xi','xii'].indexOf(s):s)
function facts(name:string,kind:Profile):Facts{
  const s=letters(name).replace(/\s*([+.,-])\s*/gu,'$1')
  const f:Facts={}
  const nums=s.match(/\d+(?:[.,+]\d+)*/g)?.map(t=>t.replace(',','.'))||[]
  if(kind==='objects'||kind==='locations'||kind==='plps'||kind==='layers'){
    const road=s.match(/(?:^|[^\p{L}\d])((?:\d{2}[акнр]|[мmрpaатеeт])-?\d{1,4}(?:-\d{2,3})?)(?![\p{L}\d])/u)
      ||s.match(/(?:^|\s)(\d{2}\s*оп\s*[мm][з3]\s*\d{3}-\d{3})/u)
    if(road)f['Дорога']=iso(road[1]!.replace(/[ -]/g,''))
    const km=s.match(/км\.?\s*(\d+(?:\+\d+)?)(?:-\s*(?:км\.?\s*)?(\d+(?:\+\d+)?))?/u)
      ||s.match(/(?:^|\s)(\d+(?:\+\d+)?)-(\d+(?:\+\d+)?)(?:\s|$)/u)
    if(km){f['Начало участка']=km[1]!;if(km[2])f['Конец участка']=km[2]}
    for(const [key,label] of [['Этап','этап'],['Пусковой комплекс','(?:пк|пусков[а-я]+ комплекс)']] as const){
      const rx=new RegExp('(?:^|\\s)([ivx]+|[0-9]+)(?:-й)? +'+label+'(?![а-я])','u')
      const v=s.match(rx)?.[1]||s.match(new RegExp('(?:^| )'+label+' +([ivx]+|[0-9]+)(?![а-я])','u'))?.[1]
      if(v)f[key]=numeral(v)
    }
    const work=s.match(/(?:^|\s)(кр|капитальн\p{L}* ремонт|рек|реконстр\p{L}*|стр|строительств\p{L}*|ремонт)(?!\p{L})/u)?.[1]
    if(work)f['Вид работ']=work.startsWith('рек')?'реконструкция':work.startsWith('стр')?'строительство':work==='ремонт'?'ремонт':'капитальный ремонт'
    const dir=s.match(/(?:^|\s)(лев\p{L}*|прав\p{L}*|прям\p{L}*|обратн\p{L}*|верхн\p{L}*|нижн\p{L}*)(?!\p{L})/u)?.[1]
    if(dir)f['Направление / сторона']=dir.slice(0,3)
    const picket=s.match(/(?:пикет|пк)\s*(\d+\+\d+)/u)?.[1]
    if(picket)f['Пикет']=picket
  }
  if(kind==='materials'||kind==='layers'){
    const range=s.match(/(?:^|\s)(\d+(?:[.,]\d+)?-\d+(?:[.,]\d+)?)/u)?.[1]
    if(range)f['Фракция']=range.replace(/,/g,'.')
    const standard=s.match(/(?:гост|ту)\s*(?:р\s*)?([\d.-]+)/u)?.[1]
    if(standard)f['Стандарт']=standard
    const grade=[...s.matchAll(/(?:^|\s)([вbпwfфмmд]|pg|бнд)\s*(\d+(?:[.,-]\d+)*)/gu)].map(m=>iso(m[1]!)+m[2]!.replace(',','.'))
    if(grade.length)f['Класс / марка']=grade.sort().join(' ')
    const unit=s.match(/\d\s*(мм|см|м|т|кг|л|м3)(?![\p{L}\d])/u)?.[1]
    if(unit)f['Размерность']=unit
  }
  if(kind==='organizations'){
    const form=s.match(/(?:^|\s)(ооо|оао|зао|пао|ао|ип|гуп|муп|фгуп)(?!\p{L})/u)?.[1]
    if(form)f['Правовая форма']=form.toUpperCase()
    const branch=s.match(/(?:^|\s)(?:филиал|мостоотряд|ф-л)[- №]*(\d+)/u)?.[1]
    if(branch)f['Филиал']=branch
    else if(/филиал|ф-л/u.test(s))f['Филиал']='указан'
  }
  if(kind==='layers'){
    const layer=s.match(/(?:верхн|нижн|подстилающ|выравнивающ|защитн|износ|основан|покрыти)[а-я]*/u)?.[0]
    if(layer)f['Слой']=layer.slice(0,5)
  }
  if(kind==='contracts'&&s)f['Номер договора']=iso(s.replace(/^(?:договор\s*)?(?:no|№)?\s*/u,'').replace(/\s/g,''))
  if(kind==='inspectors'){
    const p=dictionaryKey(name).split(' ')
    if(p[0]&&p.length>1){f['Инициалы']=p.slice(1).map(n=>n[0]).join('').toUpperCase()
      if(p[1]!.length>1)f['Имя']=p[1]!
      if(p[2]&&p[2].length>1)f['Отчество']=p[2]}
  }
  if(nums.length)f['Числовые параметры']=nums.join(' / ')
  return f
}
function mergeFacts(card:Card,profile:Profile){
  // Missing parameters may be supplied by the full object name, never by a role or a parent label.
  return {...(profile==='objects'&&card.aliases[0]?facts(card.aliases[0],profile):{}),...facts(card.name,profile),...card.pins}
}
export function dictionary(rules:Rule[]){
  const dict=new Map<string,string>()
  for(const global of [true,false])for(const r of rules)if((r.scope==='*')===global)dict.set(r.term,r.expansion)
  return dict
}
function expand(raw:string,dict:Map<string,string>,o:Options,kind:Profile){
  const used:string[]=[]
  const tokens=dictionaryKey(raw.replace(/(^|\s)([мmрpaа])\s*-?\s*(\d+)/giu,(_,p,x,n)=>p+iso(x)+n)).split(' ').filter(Boolean)
  if(!o.abbreviations||kind==='contracts'||kind==='inspectors')return {tokens,used}
  const out:string[]=[]
  for(let i=0;i<tokens.length;){
    let n=Math.min(6,tokens.length-i)
    for(;n>0;n--){
      const key=tokens.slice(i,i+n).join(' '),value=dict.get(key)
      if(!value)continue
      if(kind==='organizations'&&key==='автодор'&&value==='автомобильная дорога')continue
      used.push(key+' → '+value)
      out.push(...value.split(' '));i+=n;break
    }
    if(!n)out.push(tokens[i++]!)
  }
  return {tokens:out,used}
}
// Restricted Damerau–Levenshtein (adjacent transposition). Only bounded words reach the matrix.
export function distance(a:string,b:string){
  if(a===b)return 0
  if(Math.max(a.length,b.length)>64)return Math.max(a.length,b.length)
  let prior:number[]=[],prev=Array.from({length:b.length+1},(_,i)=>i)
  for(let i=1;i<=a.length;i++){
    const line=[i]
    for(let j=1;j<=b.length;j++){
      let v=Math.min(prev[j]!+1,line[j-1]!+1,prev[j-1]!+Number(a[i-1]!==b[j-1]))
      if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])v=Math.min(v,prior[j-2]!+1)
      line.push(v)
    }
    prior=prev;prev=line
  }
  return prev[b.length]!
}
const commonWords=new Set(['ооо','ао','ип','пао','оао','зао','дорога','автомобильная','реконструкция','ремонт','км','строительство','капитальный','область','дороги','район','по','на','для','из','гост','фракция','типа','марки','слоя','слой'])
const weight=(s:string)=>commonWords.has(s)?.26:s.length<2&&!/\d/u.test(s)?.3:Math.min(1.5,.7+s.length*.085)
export function grams(s:string){
  const g=new Set<string>()
  const t=' '+s+' '
  for(let i=0;i+2<t.length;i++)g.add(t.slice(i,i+3))
  return g
}
function variant(raw:string,kind:Profile,dict:Map<string,string>,o:Options){
  const {tokens,used}=expand(raw,dict,o,kind)
  const original=dictionaryKey(raw)
  const key=normalizedName(raw),text=tokens.join(' ')
  return {raw,key,tokens,used,text,original,bag:[...tokens].sort().join(' '),grams:grams(text),total:tokens.reduce((n,w)=>n+weight(w),0)}
}
type V=ReturnType<typeof variant>
export function prepare(card:Card,kind:Profile,dict:Map<string,string>,o:Options){
  const seen=new Set<string>(),names:V[]=[]
  for(const raw of [card.name,...card.aliases]){
    const key=normalizedName(raw)
    if(!/[\p{L}\p{N}]/u.test(key)||seen.has(key))continue
    seen.add(key);names.push(variant(raw,kind,dict,o))
  }
  return {id:card.id,names,facts:mergeFacts(card,kind)}
}
export type Prepared=ReturnType<typeof prepare>
function similarity(a:V,b:V,o:Options,kind:Profile){
  const why:string[]=[]
  if(a.key===b.key)return {score:100,why:[a.raw===b.raw?'Точное совпадение':'Совпадение после нормализации']}
  if(o.mode==='exact'||!a.tokens.length||!b.tokens.length)return {score:0,why}
  if(o.typos&&a.original!==b.original&&Math.min(a.original.length,b.original.length)>=4&&Math.max(a.original.length,b.original.length)<=48&&
    /^[а-яa-z]+$/u.test(a.original)&&/^[а-яa-z]+$/u.test(b.original)&&distance(a.original,b.original)===1)
    return {score:91,why:['Возможная опечатка · '+a.original+' ↔ '+b.original]}
  for(const w of new Set([...a.used,...b.used]))why.push(w)
  if(a.text===b.text)return {score:98,why:why.length?why:['Различаются разделители или запись кода']}
  if(o.reorder&&a.bag===b.bag)return {score:97,why:[...why,'Разный порядок слов']}
  if(kind==='inspectors'&&a.tokens[0]===b.tokens[0]&&Math.min(a.tokens.length,b.tokens.length)>1&&
     a.tokens.slice(1).map(w=>w[0]).join('')===b.tokens.slice(1).map(w=>w[0]).join(''))
    return {score:94,why:['Совпадают фамилия и инициалы']}
  const [short,long]=a.tokens.length<=b.tokens.length?[a,b]:[b,a]
  const free=new Set(long.tokens.keys())
  let total=0,anchors=0,previous=-1,ordered=true
  let edits=0,hits=0
  // Align exact words before attempting edits. Avoid scoring unrelated names by a common legal prefix.
  const matched=new Map<number,number>()
  for(const [i,w] of short.tokens.entries()){
    const j=long.tokens.findIndex((x,j)=>w===x&&free.has(j))
    if(j>=0){matched.set(i,j);free.delete(j)}
  }
  if(o.typos)for(const [i,w] of short.tokens.entries()){
    if(matched.has(i)||w.length<4||/\d/u.test(w))continue
    let best=-1,min=w.length>=9?3:2
    for(const j of free){
      const v=long.tokens[j]!
      if(v.length<4||/\d/u.test(v)||Math.abs(w.length-v.length)>=min)continue
      const d=distance(w,v)
      if(d<min){best=j;min=d}
    }
    if(best>=0){matched.set(i,best);free.delete(best);edits+=min;why.push('Возможная опечатка · '+w+' ↔ '+long.tokens[best])}
  }
  for(const [i,w] of short.tokens.entries()){
    const j=matched.get(i)
    if(j==null)continue
    if(j<previous)ordered=false
    previous=j
    const v=long.tokens[j]!
    if(!commonWords.has(w)&&weight(w)>.4)anchors++
    total+=Math.min(weight(w),weight(v));hits++
  }
  if(!o.reorder&&!ordered)return {score:0,why}
  if(!ordered)why.push('Разный порядок слов')
  const full=hits===a.tokens.length&&hits===b.tokens.length
  if(full&&edits)return {score:Math.max(70,96-edits*5-(ordered?0:2)),why}
  if(!o.partial)return {score:0,why}
  if(!anchors){
    const [small,big]=a.text.length<=b.text.length?[a.text,b.text]:[b.text,a.text]
    if(small.length>=5&&!commonWords.has(small)&&big.includes(small)&&small.length/big.length>=.55)
      return {score:Math.round(75+15*small.length/big.length),why:['Часть названия входит в другое название']}
    return {score:0,why}
  }
  let same=0
  for(const g of short.grams)if(long.grams.has(g))same++
  const dice=2*same/Math.max(1,short.grams.size+long.grams.size)
  const coverage=total/Math.max(.01,Math.min(a.total,b.total))
  const overlap=2*total/Math.max(.01,a.total+b.total)
  const contained=hits===short.tokens.length&&(anchors>1||short.tokens.some(w=>!commonWords.has(w)&&w.length>=4))
  let score=Math.round(100*(.45*coverage+.4*overlap+.15*dice))-edits*3
  if(contained)score=Math.max(score,Math.round(82+12*overlap)-edits*3)
  if(hits===1&&(!contained||short.tokens.length===1&&long.tokens.length>1))score=Math.min(score,79)
  if(short.tokens.length===1&&long.tokens.length===1&&!full)score=0
  return {score:Math.min(96,score),why:[...why,'Совпавших слов · '+hits+' из '+long.tokens.length]}
}
export function compare(a:Prepared,b:Prepared,kind:Profile,o:Options):Match{
  const common:string[]=[],differences:string[]=[]
  for(const [k,v] of Object.entries(a.facts)){
    const other=b.facts[k]
    if(!other)continue
    if(normalizedName(v)===normalizedName(other))common.push(k+' · '+v)
    else differences.push(k+' · '+v+' ↔ '+other)
  }
  if(kind==='organizations'&&!!a.facts['Филиал']!==!!b.facts['Филиал'])differences.push('Филиал указан только у одной организации')
  let score=0,left='',right='',why:string[]=[]
  for(const x of a.names)for(const y of b.names){
    const candidate=similarity(x,y,o,kind)
    if(candidate.score>score){score=candidate.score;left=x.raw;right=y.raw;why=candidate.why}
  }
  if(o.partial&&o.mode!=='exact'&&!differences.length&&['Дорога','Начало участка','Конец участка'].every(k=>a.facts[k]&&a.facts[k]===b.facts[k])&&score<90){
    score=90;why.push('Совпали дорога и обе границы участка')
  }
  if(!left){left=a.names[0]?.raw||'';right=b.names[0]?.raw||''}
  if(differences.length&&o.mode!=='exact'&&score<85&&left&&right){
    // Expose otherwise similar values with incompatible numbers only in explicit conflict mode.
    const shape=(s:string)=>dictionaryKey(s).replace(/[0-9]+/g,'#').replace(/^(?:ооо|пао|ао|ип|оао|зао) /,'')
    if(shape(left)===shape(right)&&/[а-яa-z]{2}/iu.test(shape(left))){
      score=85;why.push('Совпадает текстовая часть')
    }
  }
  if(differences.length&&!left)score=0
  return {a:a.id,b:b.id,score,exact:score===100,why,differences,common,left,right}
}
