import { describe, headerRole, norm, number, equal, type BookData, type Cell, type Difference, type Plan, type SheetData } from './core'
import { materialProfile, sectionKey } from './matching'

export type MatchState = 'automatic' | 'confirmed' | 'pending'
export interface Position {
 id:string; plan:number; side:'old'|'new'; file:string; sheet:string; row:number; section:string; sectionTitle:string
 name:string; item:string; description:string; kind:string; drawing:string; parent:string; unit:Cell; quantity:Cell
 cells:Cell[]; headers:string[]; key:number; quantityColumn:number; unitColumn:number
}
export interface Section {
 id:string; plan:number; side:'old'|'new'; title:string; file:string; sheet:string; row:number; positionIds:string[]
}
export interface SectionChoice { next:string; old:string[]; confirmed:boolean }
export interface Candidate { old:string; score:number; reasons:string[] }
export interface RowGroup { id:string; old:string[]; next:string[]; state:MatchState; aggregate:boolean; reason:string }
export interface Workspace {
 signature:string; positions:Position[]; sections:Section[]; choices:SectionChoice[]; warnings:string[]; plans:Plan[]
}
export interface Suggestions { groups:RowGroup[]; candidates:Record<string,Candidate[]>; warnings:string[] }
export const STATE:Record<MatchState,string>={automatic:'Автоматически',confirmed:'Подтверждено',pending:'Проверьте соответствие'}
const text=(v:unknown)=>String(v??'').trim()
const sectionPattern=/^(?:раздел|подраздел|глава)(?:\s|[.\d:№])/iu
const childPattern=/^(?:в грунтах|в том числе|из них|при глубине|при диаметре)(?:\s|[.:])/iu
function inferredKind(name:string,explicit:string){
 const n=norm(explicit);if(/материал/.test(n))return 'material';if(/работа/.test(n))return 'work'
 if(/^(?:конструктивный бетон|бетон\s|щебеночно|асфальтобетон|песок\s|щебень\s|арматура\s)/u.test(norm(name)))return 'material'
 if(/^(?:устройство|вращательное|бурение|монтаж|укладка|штамповые|расход бетона)/u.test(norm(name)))return 'work'
 return ''
}
function parseSheet(book:BookData,sheet:SheetData,plan:Plan,pi:number,side:'old'|'new'){
 const info=describe(sheet,side==='old'?plan.oldHeader:plan.newHeader),key=side==='old'?plan.oldKey:plan.newKey
 if(!Number.isInteger(key)||key<0||key>=info.headers.length)throw Error('Укажите столбец наименования.')
 const col=(role:string)=>info.headers.findIndex(h=>headerRole(h)===role)
 const ordinal=col('ordinal'),description=col('description'),kind=col('kind'),drawing=col('drawing'),quantity=col('quantity'),unit=col('unit')
 const positions:Position[]=[],sections:Section[]=[],warnings:string[]=[]
 let current:Section|undefined,parent='',majorSection=''
 const createSection=(title:string,row:number)=>{current={id:JSON.stringify([pi,side,'section',row]),plan:pi,side,title,file:book.path,sheet:sheet.name,row,positionIds:[]};sections.push(current);parent=''}
 for(let i=info.header;i<sheet.rows.length;i++){
  const cells=(sheet.rows[i]||[]).map((v,c)=>headerRole(info.headers[c]||'')==='calculation'&&sheet.formulas?.[`${i+1}:${c}`]?sheet.formulas[`${i+1}:${c}`]!:v),filled=cells.filter(v=>norm(v));if(!filled.length)continue
  const name=text(cells[key])
  // Numbering immediately below a multi-line header is metadata, never a position.
  if(i<info.header+3&&filled.length>=2&&filled.every(v=>/^\d{1,3}$/.test(text(v))))continue
  if(norm(name)===norm(info.headers[key])&&cells.some(v=>headerRole(text(v))==='quantity'))continue
  const title=cells.find(v=>sectionPattern.test(text(v)))
  if(title!==undefined&&title!==null&&(filled.length===1||!name||sectionPattern.test(name)||cells[0]===title)){
   const heading=text(title)
   if(/^подраздел/iu.test(heading)&&majorSection)createSection(majorSection+' / '+heading,i+1)
   else{majorSection=heading;createSection(heading,i+1)}
   continue
  }
  const explicit=info.section>=0?text(cells[info.section]):''
  if(explicit&&explicit!==current?.title)createSection(explicit,i+1)
  if(!current)createSection('Без раздела',info.header)
  const positionKind=inferredKind(name,text(cells[kind])),isChild=childPattern.test(name)
  const id=JSON.stringify([pi,side,'row',i+1])
  positions.push({id,plan:pi,side,file:book.path,sheet:sheet.name,row:i+1,section:current!.id,sectionTitle:current!.title,
   name,item:ordinal<0?'':text(cells[ordinal]),description:description<0?'':text(cells[description]),kind:positionKind,
   drawing:drawing<0?'':text(cells[drawing]),parent:isChild?parent:'',unit:cells[unit]??null,quantity:cells[quantity]??null,
   cells,headers:info.headers,key,quantityColumn:quantity,unitColumn:unit})
  current!.positionIds.push(id)
  if(!isChild&&positionKind==='work')parent=name
 }
 if(ordinal<0&&positions.length)warnings.push(`${book.path} / ${sheet.name}: столбец номера пункта не распознан. Проверьте заголовки.`)
 if(positions.some(p=>!p.name))warnings.push(`${book.path} / ${sheet.name}: есть строки без наименования. Проверьте выбор столбца и соответствия вручную.`)
 return {positions,sections,warnings}
}
function tokens(s:string){return new Set(materialProfile(s).tokens)}
function overlap(a:Set<string>,b:Set<string>){let n=0;for(const v of a)if(b.has(v))n++;return 2*n/Math.max(1,a.size+b.size)}
function nameSimilarity(a:string,b:string){
 if(!norm(a)||!norm(b))return 0
 if(norm(a)===norm(b))return 1
 const x=materialProfile(a),y=materialProfile(b)
 if(x.signature&&x.signature===y.signature)return .97
 return overlap(new Set(x.tokens),new Set(y.tokens))*.94
}
export function buildWorkspace(books:Map<string,BookData>,plans:Plan[],signature:string):Workspace {
 if(!plans.length||plans.length>1200)throw Error('Нет корректных пар листов.')
 const positions:Position[]=[],sections:Section[]=[],warnings:string[]=[],seen=new Set<string>()
 plans.forEach((plan,pi)=>{
  for(const side of ['old','new'] as const){
   const id=side==='old'?plan.oldId:plan.newId,name=side==='old'?plan.oldSheet:plan.newSheet;if(!name)continue
   const book=books.get(id),sheet=book?.sheets.find(s=>s.name===name),unique=JSON.stringify([id,name])
   if(!book||!sheet)throw Error('Некорректная пара листов.')
   if(seen.has(unique))throw Error('Лист включён в сверку дважды. Исправьте пары листов.');seen.add(unique)
   if(!sheet.rows.length)continue
   const parsed=parseSheet(book,sheet,plan,pi,side);positions.push(...parsed.positions);sections.push(...parsed.sections);warnings.push(...parsed.warnings)
  }
  const o=positions.find(p=>p.plan===pi&&p.side==='old'),n=positions.find(p=>p.plan===pi&&p.side==='new')
  if(!Array.isArray(plan.fields))throw Error('Некорректные настройки полей.')
  const enabled=plan.fields.filter(f=>f.enabled),oc=new Set<number>(),nc=new Set<number>()
  if(o&&n&&!enabled.length)throw Error('Выберите хотя бы одно общее поле для сравнения.')
  for(const f of enabled){
   if(!Number.isInteger(f.old)||!Number.isInteger(f.next)||f.old< -1||f.next< -1||(f.old<0&&f.next<0)||!['text','number'].includes(f.kind)||(o&&f.old>=o.headers.length)||(n&&f.next>=n.headers.length))throw Error('Некорректное соответствие столбцов.')
   if(f.old>=0&&oc.has(f.old)||f.next>=0&&nc.has(f.next))throw Error('Один столбец нельзя сравнивать с несколькими полями.')
   if(f.old>=0)oc.add(f.old);if(f.next>=0)nc.add(f.next)
  }
 })
 if(positions.length>60000)throw Error('Больше 60 000 позиций. Уменьшите пакет.')
 const byId=new Map(positions.map(p=>[p.id,p]))
 const samples=new Map(sections.map(s=>[s.id,new Set(s.positionIds.slice(0,400).map(id=>materialProfile(byId.get(id)!.name).signature).filter(Boolean))]))
 const choices:SectionChoice[]=sections.filter(s=>s.side==='new').map(s=>{
  const candidates=sections.filter(o=>o.side==='old'&&o.plan===s.plan).map(o=>({id:o.id,score:
   (sectionKey(s.title)===sectionKey(o.title)?1:nameSimilarity(s.title,o.title))*.6+overlap(samples.get(s.id)!,samples.get(o.id)!)*.4})).sort((a,b)=>b.score-a.score)
  const best=candidates[0]
  return {next:s.id,old:best&&best.score>=.45&&(!candidates[1]||best.score-candidates[1].score>=.08)?[best.id]:[],confirmed:false}
 })
 return {signature,positions,sections,choices,warnings,plans}
}
export function validateChoices(ws:Workspace,input:unknown,requireConfirmed=false):SectionChoice[]{
 if(!Array.isArray(input)||input.length!==ws.sections.filter(s=>s.side==='new').length)throw Error('Неполный список соответствий разделов.')
 const sections=new Map(ws.sections.map(s=>[s.id,s])),seen=new Set<string>()
 return input.map(c=>{
  if(!c||typeof c.next!=='string'||!Array.isArray(c.old)||typeof c.confirmed!=='boolean')throw Error('Некорректное соответствие разделов.')
  const n=sections.get(c.next);if(!n||n.side!=='new'||seen.has(n.id))throw Error('Раздел отсутствует или повторяется.');seen.add(n.id)
  if(requireConfirmed&&!c.confirmed)throw Error('Сначала подтвердите соответствия разделов.')
  if(new Set(c.old).size!==c.old.length||c.old.some((id:unknown)=>typeof id!=='string'||sections.get(id)?.side!=='old'||sections.get(id)?.plan!==n.plan))throw Error('Некорректный исходный раздел.')
  return {next:c.next,old:[...c.old],confirmed:c.confirmed}
 })
}
export function validateGroups(ws:Workspace,input:unknown,confirmedOnly=false):RowGroup[]{
 if(!Array.isArray(input)||input.length>60000)throw Error('Некорректный список соответствий строк.')
 const positions=new Map(ws.positions.map(p=>[p.id,p])),used=new Set<string>(),ids=new Set<string>()
 return input.map(g=>{
  if(!g||typeof g.id!=='string'||ids.has(g.id)||!Array.isArray(g.old)||!Array.isArray(g.next)||!['automatic','confirmed','pending'].includes(g.state)||typeof g.aggregate!=='boolean'||typeof g.reason!=='string'||g.reason.length>2000)throw Error('Некорректное соответствие строк.')
  if(!g.old.length&&!g.next.length)throw Error('Пустая группа строк.')
  if(g.old.length>200||g.next.length>200)throw Error('В одной группе допускается до 200 позиций с каждой стороны.')
  if(confirmedOnly&&g.state!=='confirmed')throw Error('Ожидались только подтверждённые решения.')
  ids.add(g.id);let plan:number|undefined
  for(const [side,refs] of [['old',g.old],['new',g.next]] as const)for(const id of refs){
   const p=positions.get(id);if(!p||p.side!==side)throw Error('Позиция отсутствует в этих файлах.')
   if(used.has(id))throw Error('Одна позиция включена в несколько пар. Сначала освободите её в прежней паре.');used.add(id)
   if(plan!==undefined&&p.plan!==plan)throw Error('Группа должна относиться к одной паре листов.');plan=p.plan
  }
  if(g.aggregate){
   if(!g.old.length||!g.next.length)throw Error('Для суммы нужны позиции с обеих сторон.')
   const ps=[...g.old,...g.next].map(id=>positions.get(id)!)
   if(!norm(ps[0]!.unit)||ps.some(p=>norm(p.unit)!==norm(ps[0]!.unit)||number(p.quantity)===null))throw Error('Для суммы нужны числовые объёмы и одинаковые непустые единицы измерения у всех позиций.')
  }
  return {id:g.id,old:[...g.old],next:[...g.next],state:g.state,aggregate:g.aggregate,reason:g.reason}
 })
}
function scorePair(o:Position,n:Position):Candidate|null{
 const kindConflict=!!o.kind&&!!n.kind&&o.kind!==n.kind
 const main=nameSimilarity(o.name,n.name)
 // Identifier is descriptive text, not a key. It contributes only supporting evidence.
 const description=Math.max(o.description?nameSimilarity(o.description,n.name):0,n.description?nameSimilarity(n.description,o.name):0,o.description&&n.description?nameSimilarity(o.description,n.description):0)
 if(main<.35&&description<.6)return null
 const reasons:string[]=[];let score=main*.76
 if(kindConflict){score-=.22;reasons.push('Различается тип позиции — проверьте соответствие')}
 if(main===1){score+=.12;reasons.push('Совпадает полное наименование')}else if(main>=.9)reasons.push('Совпадает основа наименования; характеристики могли измениться');else reasons.push('Похожее содержание наименования')
 if(description>=.5){score+=description*.1;reasons.push('Описание в «Идентификаторе» поддерживает соответствие')}
 if(o.parent||n.parent){const context=nameSimilarity(o.parent,n.parent);if(o.parent&&norm(o.parent)===norm(n.parent)){score+=.18;reasons.push('Совпадает полная родительская работа')}else if(context>=.8){score+=context*.06;reasons.push('Похожа родительская работа — проверьте её соответствие')}else score-=.15}
 if(o.drawing&&norm(o.drawing)===norm(n.drawing)){score+=.08;reasons.push('Совпадает ссылка на чертёж')}
 if(norm(o.unit)&&norm(o.unit)===norm(n.unit)){score+=.04;reasons.push('Совпадают единицы')}
 if(o.item&&norm(o.item)===norm(n.item))score+=.02
 if(o.kind&&o.kind===n.kind)score+=.02
 return {old:o.id,score,reasons}
}
export function suggestRows(ws:Workspace,choicesInput:unknown,fixedInput:unknown):Suggestions {
 const choices=validateChoices(ws,choicesInput,true),fixed=validateGroups(ws,fixedInput,true)
 const byId=new Map(ws.positions.map(p=>[p.id,p])),usedOld=new Set(fixed.flatMap(g=>g.old)),usedNew=new Set(fixed.flatMap(g=>g.next))
 const old=ws.positions.filter(p=>p.side==='old'&&!usedOld.has(p.id)),next=ws.positions.filter(p=>p.side==='new'&&!usedNew.has(p.id))
 const allowed=new Map(choices.map(c=>[c.next,new Set(c.old)])),index=new Map<string,Set<string>>()
 for(const p of old)for(const token of tokens(p.name+' '+p.description)){const k=p.plan+'|'+token;if(!index.has(k))index.set(k,new Set());index.get(k)!.add(p.id)}
 const candidates:Record<string,Candidate[]>={},reverse=new Map<string,{next:string;score:number}[]>(),truncated=new Set<string>(),warnings:string[]=[]
 for(const n of next){
  const permitted=allowed.get(n.section)!,ids=new Set<string>()
  const buckets=[...tokens(n.name+' '+n.description)].map(t=>[...(index.get(n.plan+'|'+t)||[])].filter(id=>permitted.has(byId.get(id)!.section))).filter(a=>a.length).sort((a,b)=>a.length-b.length)
  for(const bucket of buckets.filter(b=>b.length<=1500).slice(0,4))for(const id of bucket)ids.add(id)
  if(!ids.size)for(const id of buckets[0]||[])ids.add(id)
  if(ids.size>1500)truncated.add(n.id)
  const scored=[...ids].slice(0,1500).map(id=>scorePair(byId.get(id)!,n)).filter((x):x is Candidate=>!!x&&x.score>=.32).sort((a,b)=>b.score-a.score)
  candidates[n.id]=scored.slice(0,5)
  for(const c of scored){if(!reverse.has(c.old))reverse.set(c.old,[]);reverse.get(c.old)!.push({next:n.id,score:c.score})}
 }
 for(const list of reverse.values())list.sort((a,b)=>b.score-a.score)
 const groups=[...fixed]
 for(const n of next){
  const list=candidates[n.id]||[],best=list[0];if(!best||truncated.has(n.id))continue
  const back=reverse.get(best.old)!,mutual=back[0]!.next===n.id
  if(!mutual||(list[1]&&best.score-list[1].score<.07)||(back[1]&&best.score-back[1].score<.07))continue
  const o=byId.get(best.old)!,exact=norm(o.name)===norm(n.name)&&!!norm(n.name)
  const parentSafe=(!o.parent&&!n.parent)||(!!o.parent&&norm(o.parent)===norm(n.parent))
  groups.push({id:'auto:'+n.id,old:[o.id],next:[n.id],state:exact&&parentSafe&&!(o.kind&&n.kind&&o.kind!==n.kind)?'automatic':'pending',aggregate:false,reason:best.reasons.join('; ')})
 }
 if(truncated.size)warnings.push(`У ${truncated.size} позиций слишком много кандидатов. Автоматическая пара не назначена; используйте поиск исходной строки.`)
 return {groups,candidates,warnings}
}
function uniqueValues(values:Cell[]):Cell {const result=[...new Map(values.map(v=>[norm(v),v])).values()];return result.length===1?result[0]!:result.map(v=>text(v)||'—').join(' | ').slice(0,16000)}
export function reconcile(ws:Workspace,choicesInput:unknown,groupsInput:unknown):Difference[]{
 validateChoices(ws,choicesInput,true);const groups=validateGroups(ws,groupsInput)
 const byId=new Map(ws.positions.map(p=>[p.id,p])),byNew=new Map(groups.flatMap(g=>g.next.map(id=>[id,g] as const))),byOld=new Map(groups.flatMap(g=>g.old.map(id=>[id,g] as const)))
 const render=(n:Position|undefined,old:Position[],group:RowGroup|undefined):Difference=>{
  const o=old[0],plan=ws.plans[(n||o)!.plan]!,state=group?.state||'pending',multi=old.length>1||(group?.next.length||0)>1
  const compatible=!!n&&old.length>0&&!!norm(n.unit)&&old.every(p=>norm(p.unit)===norm(n.unit))
  const perPositionAggregate=!!group?.aggregate&&group.next.length===1
  const oldQuantity=multi?(perPositionAggregate?old.reduce((sum,p)=>sum+number(p.quantity)!,0):null):o?.quantity??null
  const oldName=old.map(p=>p.name).join('\n').slice(0,16000),oldUnit=uniqueValues(old.map(p=>p.unit))??null,newQuantity=n?.quantity??null
  const x=number(oldQuantity),y=number(newQuantity),changes:Difference['changes']=[],changedColumns:number[]=[]
  const oldValue=(col:number):Cell=>col<0?null:uniqueValues(old.map(p=>p.cells[col]??null))??null
  for(const f of plan.fields.filter(f=>f.enabled)){
   if((f.old<0&&f.next<0)||!Number.isInteger(f.old)||!Number.isInteger(f.next))throw Error('Некорректное соответствие полей.')
   if(f.old>=((o?.headers.length)??Infinity)||f.next>=((n?.headers.length)??Infinity))throw Error('Столбец отсутствует. Повторите настройку полей.')
   let a=oldValue(f.old),b=n&&f.next>=0?n.cells[f.next]??null:null
   if(multi&&o&&f.old===o.quantityColumn){a=oldQuantity;if(!perPositionAggregate)continue}
   if(!o||!n||f.old<0||f.next<0||!equal(a,b,f.kind)){
    const v=number(a),w=number(b);changes.push({field:f.label,before:a,after:b,column:f.next,delta:f.kind==='number'&&compatible&&v!==null&&w!==null?w-v:null})
    if(n&&o&&f.next>=0)changedColumns.push(f.next)
   }
  }
  let groupNote=''
  if(multi){groupNote=`Группа: ${old.length} исходных → ${group?.next.length||0} новых позиций. `
   if(group?.aggregate){const totalOld=old.reduce((s,p)=>s+number(p.quantity)!,0),totalNew=group.next.reduce((s,id)=>s+number(byId.get(id)!.quantity)!,0);groupNote+=`Подтверждено суммирование: ${totalOld} → ${totalNew}; разница ${Number((totalNew-totalOld).toPrecision(12))} ${text(oldUnit)}. Объём не распределяется автоматически между новыми строками.`}
   else groupNote+='Суммирование не выбрано; объёмы отдельных строк показаны в составе группы.'
  }
  const status=!o||!n?(state==='pending'?'review':!o?'added':'removed'):changes.length?'changed':'same'
  return {oldFile:o?.file||'',newFile:n?.file||'',oldSheet:o?.sheet||'',newSheet:n?.sheet||'',oldRow:old.length===1?o!.row:null,newRow:n?.row??null,
   section:n?.sectionTitle||o?.sectionTitle||'',oldName,newName:n?.name||'',status,method:group?.reason||'Соответствие ещё не подтверждено',score:null,changes,
   oldItem:old.map(p=>p.item||'—').join(' + '),newItem:n?.item||'',oldQuantity,newQuantity,oldUnit,newUnit:n?.unit??null,
   quantityDelta:compatible&&x!==null&&y!==null?y-x:null,nameChanged:!!n&&!!o&&changedColumns.includes(n.key),quantityChanged:!!n&&!!o&&changedColumns.includes(n.quantityColumn),unitChanged:!!n&&!!o&&changedColumns.includes(n.unitColumn),
   matchState:state,groupId:group?.id,groupNote,newHeaders:n?.headers,newValues:n?.cells,changedColumns,oldDescription:old.map(p=>p.description).filter(Boolean).join('\n'),newDescription:n?.description||'',planIndex:(n||o)!.plan,
   oldRefs:old.map(p=>`${p.file} / ${p.sheet} / ${p.sectionTitle} / пункт ${p.item||'—'} / строка ${p.row}`),newRefs:group?.next.map(id=>{const p=byId.get(id)!;return `${p.file} / ${p.sheet} / пункт ${p.item||'—'} / строка ${p.row}`})||[]}
 }
 const result:Difference[]=ws.positions.filter(p=>p.side==='new').map(n=>{const g=byNew.get(n.id);return render(n,(g?.old||[]).map(id=>byId.get(id)!),g)})
 for(const o of ws.positions.filter(p=>p.side==='old')){const g=byOld.get(o.id);if(g?.next.length)continue;result.push(render(undefined,[o],g))}
 if(result.reduce((n,r)=>n+Math.max(1,r.changes.length),0)>100000)throw Error('Больше 100 000 изменений. Сравните меньший пакет.')
 return result
}
export interface SavedDecisions {version:1;signature:string;choices:SectionChoice[];groups:RowGroup[]}
export function readDecisions(ws:Workspace,input:unknown):SavedDecisions {
 const v=input as SavedDecisions
 if(!v||v.version!==1||v.signature!==ws.signature)throw Error('Решения относятся к другим файлам или настройкам. Загрузите те же версии файлов с теми же параметрами.')
 return {version:1,signature:ws.signature,choices:validateChoices(ws,v.choices),groups:validateGroups(ws,v.groups,true)}
}
export function changedFragments(before:string,after:string):Array<{text:string;changed:boolean}>{
 const split=(s:string)=>s.match(/[\p{L}\p{N}₀-₉]+|[^\p{L}\p{N}₀-₉]+/gu)||[]
 const a=split(before),b=split(after);if(a.length>250||b.length>250)return [{text:after,changed:norm(before)!==norm(after)}]
 const dp=Array.from({length:a.length+1},()=>new Uint16Array(b.length+1))
 for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--)dp[i]![j]=norm(a[i])===norm(b[j])?1+dp[i+1]![j+1]!:Math.max(dp[i+1]![j]!,dp[i]![j+1]!)
 const keep=new Set<number>();let i=0,j=0;while(i<a.length&&j<b.length){if(norm(a[i])===norm(b[j])){keep.add(j);i++;j++}else if(dp[i+1]![j]!>=dp[i]![j+1]!)i++;else j++}
 return b.map((t,k)=>({text:t,changed:!keep.has(k)&&!!t.trim()}))
}
