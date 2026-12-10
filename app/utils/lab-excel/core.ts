import { matchRows, materialProfile } from './matching'
/** Content comparison only. Never evaluates formulas or removes specifications from equality. */
export type Cell = string | number | null
export interface SheetData { name: string; rows: Cell[][]; warnings: string[]; formulas?:Record<string,string> }
export interface BookData { id: string; name: string; path: string; sheets: SheetData[] }
export interface SheetInfo { name: string; header: number; headers: string[]; preview: Cell[][]; count: number; identity: number; section: number; warnings: string[]; samples?:string[]; object?:string }
export interface BookInfo { id: string; name: string; path: string; sheets: SheetInfo[] }
export interface Mapping { old: number; next: number; label: string; enabled: boolean; kind: 'text' | 'number' }
export interface Plan { oldId: string; newId: string; oldSheet: string; newSheet: string; oldHeader: number; newHeader: number; oldKey: number; newKey: number; fields: Mapping[] }
export type Status = 'same' | 'changed' | 'added' | 'removed' | 'review'
export interface Change { field: string; before: Cell; after: Cell; delta: number | null; column?:number }
export interface Difference { oldFile: string; newFile: string; oldSheet: string; newSheet: string; oldRow: number | null; newRow: number | null; section: string; oldName: string; newName: string; status: Status; method: string; score: number | null; changes: Change[]; oldItem:string; newItem:string; oldQuantity:Cell; newQuantity:Cell; oldUnit:Cell; newUnit:Cell; quantityDelta:number|null; nameChanged:boolean; quantityChanged:boolean; unitChanged:boolean; matchState?:'automatic'|'confirmed'|'pending'; groupId?:string; groupNote?:string; newHeaders?:string[]; newValues?:Cell[]; changedColumns?:number[]; oldDescription?:string; newDescription?:string; planIndex?:number; oldRefs?:string[]; newRefs?:string[] }
export const STATUS: Record<Status,string> = {same:'Без изменений',changed:'Изменено',added:'Добавлено',removed:'Удалено',review:'Требует проверки'}
export const LIMITS = { files: 40, fileBytes: 10*1024*1024, totalBytes: 50*1024*1024, expandedBytes: 80*1024*1024, sheets: 30, rows: 15000, columns: 150, cells: 400000, results: 60000 }
export function norm(value: Cell | undefined): string {
  return String(value ?? '').normalize('NFKC').toLowerCase().replace(/ё/g,'е')
    .replace(/куб\.?\s*м(?=\s|$|[.,;])/gu,'м3').replace(/\s+/g,' ').trim().replace(/[.,;]+$/g,'').trim()
}
export function number(value: Cell): number | null {
  if(typeof value==='number')return Number.isFinite(value)?value:null
  const text=String(value??'').trim().replace(/[\u00a0\u202f\u2009]/g,' ').replace(/−/g,'-')
  // Do not discard signs, inequalities or units. “<5” and “5 кг” are not simply 5.
  if(!/^[+-]?(?:\d{1,3}(?: \d{3})+|\d+)(?:[.,]\d+)?(?:[eE][+-]?\d+)?$/.test(text))return null
  const n=Number(text.replace(/ /g,'').replace(',','.'));return Number.isFinite(n)?n:null
}
export function equal(a:Cell,b:Cell,kind:Mapping['kind']) {
  const x=number(a),y=number(b)
  if(kind==='number'&&x!==null&&y!==null)return Math.abs(x-y)<=Number.EPSILON*4*Math.max(1,Math.abs(x),Math.abs(y))
  return norm(a)===norm(b)
}
export function headerRole(s:string):string {
 const n=norm(s)
 if(/формула/.test(n))return 'calculation'
 if(/^идентификатор|дополнительное описание/.test(n))return 'description'
 if(/тип позиции/.test(n))return 'kind'
 if(/ссылка.*чертеж|чертеж|спецификац/.test(n))return 'drawing'
 if(/наименование файла/.test(n))return 'file'
 if(/наименование|название|описание/.test(n))return 'name'
 if(/объем|количество|кол-во/.test(n))return 'quantity'
 if(/ед.*изм|единиц/.test(n))return 'unit'
 if(/^(?:(?:№|no|n|номер)\s*(?:п\s*[/.]\s*п\.?|пп|пункта|позиции)?|п\s*[/.]\s*п\.?|пп|пункт|позиция)$/.test(n))return 'ordinal'
 return n
}
export function describe(sheet:SheetData,header?:number):SheetInfo {
 if(!sheet.rows.length)throw Error(`Лист «${sheet.name}» пуст.`)
 if(header!==undefined&&(!Number.isInteger(header)||header<1))throw Error('Номер строки заголовков должен быть целым числом от 1.')
 let index=header===undefined?-1:header-1
 if(index<0){
  let best=-1
  sheet.rows.slice(0,60).forEach((row,i)=>{
   const filled=row.filter(v=>norm(v));const roles=filled.map(v=>headerRole(String(v)))
   const score=(roles.includes('name')?100:0)+(roles.includes('quantity')?30:0)+(roles.includes('unit')?20:0)+filled.filter(v=>typeof v==='string').length
   if(filled.length>=2&&score>best){best=score;index=i}
  })
 }
 if(header===undefined&&index<0)index=sheet.rows.findIndex(row=>row.some(v=>norm(v)))
 if(!Number.isInteger(index)||index<0||index>=sheet.rows.length)throw Error(`Укажите существующую строку заголовков листа «${sheet.name}».`)
 const width=Math.max(...sheet.rows.slice(index).map(r=>r.length))
 const headers=Array.from({length:width},(_,c)=>String(sheet.rows[index]?.[c]??'').trim()||`Столбец ${c+1}`)
 const identity=headers.findIndex(h=>headerRole(h)==='name')
 const section=headers.findIndex(h=>/^раздел(?:\s|$)/.test(norm(h)))
 const samples=[...new Set(sheet.rows.slice(index+1,index+501).map(r=>materialProfile(String(r[identity<0?0:identity]??'')).signature).filter(Boolean))]
 let object=''
 for(const row of sheet.rows.slice(0,index)){const at=row.findIndex(v=>/наименование объекта/.test(norm(v)));if(at>=0){object=String(row.slice(at+1).find(v=>norm(v))||'');if(object)break}}
 return {name:sheet.name,header:index+1,headers,preview:sheet.rows.slice(index+1,index+6),count:sheet.rows.length-index-1,identity:identity<0?0:identity,section,warnings:sheet.warnings,samples,object}
}
export function mappings(old:SheetInfo,next:SheetInfo):Mapping[] {
 const used=new Set<number>();const result:Mapping[]=[]
 old.headers.forEach((label,i)=>{
  let found=next.headers.map((h,j)=>({h,j})).filter(v=>!used.has(v.j)&&norm(v.h)===norm(label))
  if(found.length!==1){const role=headerRole(label);found=next.headers.map((h,j)=>({h,j})).filter(v=>!used.has(v.j)&&headerRole(v.h)===role)}
  const j=found.length===1?found[0]!.j:-1
  if(j>=0)used.add(j)
  result.push({old:i,next:j,label,enabled:j>=0&&headerRole(label)!=='ordinal',kind:headerRole(label)==='quantity'?'number':'text'})
 })
 next.headers.forEach((label,j)=>{if(!used.has(j))result.push({old:-1,next:j,label,enabled:false,kind:headerRole(label)==='quantity'?'number':'text'})})
 return result
}
export function filePairs(old:BookInfo[],next:BookInfo[]):Array<{oldId:string;newId:string}> {
 const used=new Set<string>();const pairs:Array<{oldId:string;newId:string}>=[]
 for(const book of old){
  let candidates=next.filter(n=>!used.has(n.id)&&norm(n.path)===norm(book.path))
  if(!candidates.length&&old.filter(b=>norm(b.name)===norm(book.name)).length===1&&next.filter(b=>norm(b.name)===norm(book.name)).length===1)candidates=next.filter(n=>!used.has(n.id)&&norm(n.name)===norm(book.name))
  const chosen=candidates.length===1?candidates[0]:undefined
  if(chosen)used.add(chosen.id)
  pairs.push({oldId:book.id,newId:chosen?.id||''})
 }
 for(const book of next)if(!used.has(book.id))pairs.push({oldId:'',newId:book.id})
 return pairs
}
export function sheetPlans(old:BookInfo|undefined,next:BookInfo|undefined):Plan[] {
 const used=new Set<string>();const plans:Plan[]=[]
 const make=(o?:SheetInfo,n?:SheetInfo):Plan=>({oldId:old?.id||'',newId:next?.id||'',oldSheet:o?.name||'',newSheet:n?.name||'',oldHeader:o?.header||1,newHeader:n?.header||1,oldKey:o?.identity||0,newKey:n?.identity||0,fields:o&&n?mappings(o,n):(o||n)!.headers.map((label,i)=>({old:o?i:-1,next:n?i:-1,label,enabled:headerRole(label)!=='ordinal',kind:headerRole(label)==='quantity'?'number':'text'}))})
 for(const o of old?.sheets||[]){
  let candidates=(next?.sheets||[]).filter(n=>!used.has(n.name)&&norm(n.name)===norm(o.name))
  if(!candidates.length&&o.object){const same=(next?.sheets||[]).filter(n=>!used.has(n.name)&&!old?.sheets.some(v=>v!==o&&norm(v.name)===norm(n.name))&&norm(n.object)===norm(o.object));if(same.length===1&&(old?.sheets||[]).filter(v=>norm(v.object)===norm(o.object)).length===1)candidates=same}
  if(!candidates.length){
   const similarity=(a:SheetInfo,b:SheetInfo)=>{const x=new Set(a.samples||[]),y=new Set(b.samples||[]);return [...x].filter(v=>y.has(v)).length/Math.max(1,x.size,y.size)}
   const ranked=(next?.sheets||[]).filter(n=>!used.has(n.name)&&!old?.sheets.some(v=>v!==o&&norm(v.name)===norm(n.name))).map(n=>({n,score:similarity(o,n)})).sort((a,b)=>b.score-a.score)
   const best=ranked[0]
   if(best&&best.score>=.6&&(ranked.length===1||best.score-ranked[1]!.score>=.1)){
    const reverse=(old?.sheets||[]).map(v=>({v,score:similarity(v,best.n)})).sort((a,b)=>b.score-a.score)
    if(reverse[0]?.v===o&&(reverse.length===1||best.score-reverse[1]!.score>=.1))candidates=[best.n]
   }
  }
  // A single sheet on each side can be renamed; user sees/edits this pair before comparison.
  if(!candidates.length&&old?.sheets.length===1&&next?.sheets.length===1)candidates=[next.sheets[0]!]
  const n=candidates.length===1?candidates[0]:undefined;if(n)used.add(n.name);plans.push(make(o,n))
 }
 for(const n of next?.sheets||[])if(!used.has(n.name))plans.push(make(undefined,n))
 return plans
}
interface Row { index:number; name:string; section:string; cells:Cell[] }
function rows(sheet:SheetData,info:SheetInfo,key:number):Row[] {
 let section='';const result:Row[]=[]
 for(let i=info.header;i<sheet.rows.length;i++){
  const cells=sheet.rows[i]!;if(!cells.some(v=>norm(v)))continue
  const name=String(cells[key]??'')
  if(info.section>=0)section=String(cells[info.section]??'')
  else if(/^раздел\b/iu.test(name)||/^раздел\s/iu.test(name))section=name
  result.push({index:i+1,name,section,cells})
 }
 return result
}
export function compareSheet(old:SheetData|undefined,next:SheetData|undefined,plan:Plan,threshold=.8):{rows:Difference[];warnings:string[]} {
 const oi=old?describe(old,plan.oldHeader):undefined,ni=next?describe(next,plan.newHeader):undefined
 if(old&&(!Number.isInteger(plan.oldKey)||plan.oldKey<0||plan.oldKey>=oi!.headers.length))throw Error('Не выбрано поле сопоставления старых строк.')
 if(next&&(!Number.isInteger(plan.newKey)||plan.newKey<0||plan.newKey>=ni!.headers.length))throw Error('Не выбрано поле сопоставления новых строк.')
 const fields=plan.fields.filter(f=>f.enabled)
 if(!fields.length)throw Error('Выберите хотя бы одно поле для сравнения.')
 const oldCols=new Set<number>(),newCols=new Set<number>()
 for(const f of fields){
  if((f.old<0&&f.next<0)||!Number.isInteger(f.old)||!Number.isInteger(f.next)||f.old< -1||f.next< -1||(f.old>=0&&(!oi||f.old>=oi.headers.length))||(f.next>=0&&(!ni||f.next>=ni.headers.length)))throw Error('Некорректное соответствие столбцов.')
  if((f.old>=0&&oldCols.has(f.old))||(f.next>=0&&newCols.has(f.next)))throw Error('Один столбец нельзя сравнивать с несколькими полями. Исправьте соответствия.')
  if(f.old>=0)oldCols.add(f.old);if(f.next>=0)newCols.add(f.next)
 }
 const os=old?rows(old,oi!,plan.oldKey):[],ns=next?rows(next,ni!,plan.newKey):[]
 const cell=(r:Row,col:number)=>col<0?null:r.cells[col]??null
 const oldOrdinal=oi?.headers.findIndex(h=>headerRole(h)==='ordinal')??-1,newOrdinal=ni?.headers.findIndex(h=>headerRole(h)==='ordinal')??-1
 const input=(data:Row[],isOld:boolean)=>data.map(r=>({name:r.name,section:r.section,item:String(cell(r,isOld?oldOrdinal:newOrdinal)??''),fingerprint:JSON.stringify(fields.map(f=>{const v=cell(r,isOld?f.old:f.next),n=number(v);return f.kind==='number'&&n!==null?n:norm(v)}))}))
 const {matches,used,uncertainOld,uncertainNew,warnings}=matchRows(input(os,true),input(ns,false),threshold)
 if(os.length&&oldOrdinal<0||ns.length&&newOrdinal<0)warnings.push('Не распознан столбец номера пункта в одной из ведомостей. Номера строк Excel не подставляются вместо пунктов. Проверьте строку заголовков.')
 const result:Difference[]=[]
 const emit=(o:Row|undefined,n:Row|undefined,review=false,method='',score:number|null=null)=>{
  const changes:Change[]=[]
  const oldUnit=oi?.headers.findIndex(h=>headerRole(h)==='unit')??-1,newUnit=ni?.headers.findIndex(h=>headerRole(h)==='unit')??-1
  const compatibleUnits=(oldUnit<0&&newUnit<0)||(!!o&&!!n&&oldUnit>=0&&newUnit>=0&&norm(cell(o,oldUnit))===norm(cell(n,newUnit)))
  for(const f of fields){const a=o?cell(o,f.old):null,b=n?cell(n,f.next):null
   // A missing column is a structural change even when its cells are blank.
   if(!o||!n||f.old<0||f.next<0||!equal(a,b,f.kind)){
    const x=number(a),y=number(b);changes.push({field:f.label,before:a,after:b,delta:f.kind==='number'&&compatibleUnits&&o&&n&&f.old>=0&&f.next>=0&&x!==null&&y!==null?y-x:null})
   }
  }
  const oldQuantityCol=oi?.headers.findIndex(h=>headerRole(h)==='quantity')??-1,newQuantityCol=ni?.headers.findIndex(h=>headerRole(h)==='quantity')??-1
  const oldQuantity=o?cell(o,oldQuantityCol):null,newQuantity=n?cell(n,newQuantityCol):null
  const oldU=o?cell(o,oldUnit):null,newU=n?cell(n,newUnit):null
  const x=number(oldQuantity),y=number(newQuantity)
  const fieldChanged=(oldCol:number,newCol:number)=>!!o&&!!n&&fields.some(f=>f.old===oldCol&&f.next===newCol&&!equal(cell(o,f.old),cell(n,f.next),f.kind))
  result.push({oldFile:'',newFile:'',oldSheet:old?.name||'',newSheet:next?.name||'',oldRow:o?.index??null,newRow:n?.index??null,section:n?.section||o?.section||'',oldName:o?.name||'',newName:n?.name||'',status:review?'review':!o?'added':!n?'removed':changes.length?'changed':'same',method:method||(review?'Неоднозначное соответствие':!o?'Нет старой строки':!n?'Нет новой строки':''),score,changes,
   oldItem:o?String(cell(o,oldOrdinal)??''):'',newItem:n?String(cell(n,newOrdinal)??''):'',oldQuantity,newQuantity,oldUnit:oldU,newUnit:newU,
   quantityDelta:o&&n&&compatibleUnits&&x!==null&&y!==null?y-x:null,nameChanged:fieldChanged(plan.oldKey,plan.newKey),quantityChanged:fieldChanged(oldQuantityCol,newQuantityCol),unitChanged:fieldChanged(oldUnit,newUnit)})
 }
 ns.forEach((n,j)=>{const m=matches.get(j);emit(m?os[m.i]:undefined,n,m?.review||uncertainNew.has(j),m?.method,m?.score)})
 os.forEach((o,i)=>{if(!used.has(i))emit(o,undefined,uncertainOld.has(i))})
 const paired=result.filter(r=>r.oldRow!==null&&r.newRow!==null).length
 if(os.length>=20&&ns.length>=20&&paired<Math.min(os.length,ns.length)*.2)warnings.push('Сопоставлено меньше 20% строк. Проверьте пары листов, строку заголовков и столбцы наименования; не считайте все несопоставленные позиции подтверждёнными добавлениями/удалениями.')
 return {rows:result,warnings}
}
