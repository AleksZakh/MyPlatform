/** Content comparison only. Never evaluates formulas or removes specifications from equality. */
export type Cell = string | number | null
export interface SheetData { name: string; rows: Cell[][]; warnings: string[] }
export interface BookData { id: string; name: string; path: string; sheets: SheetData[] }
export interface SheetInfo { name: string; header: number; headers: string[]; preview: Cell[][]; count: number; identity: number; section: number; warnings: string[] }
export interface BookInfo { id: string; name: string; path: string; sheets: SheetInfo[] }
export interface Mapping { old: number; next: number; label: string; enabled: boolean; kind: 'text' | 'number' }
export interface Plan { oldId: string; newId: string; oldSheet: string; newSheet: string; oldHeader: number; newHeader: number; oldKey: number; newKey: number; fields: Mapping[] }
export type Status = 'same' | 'changed' | 'added' | 'removed' | 'review'
export interface Change { field: string; before: Cell; after: Cell; delta: number | null }
export interface Difference { oldFile: string; newFile: string; oldSheet: string; newSheet: string; oldRow: number | null; newRow: number | null; section: string; oldName: string; newName: string; status: Status; method: string; score: number | null; changes: Change[] }
export const STATUS: Record<Status,string> = {same:'Без изменений',changed:'Изменено',added:'Добавлено',removed:'Удалено',review:'Требует проверки'}
export const LIMITS = { files: 40, fileBytes: 10*1024*1024, totalBytes: 50*1024*1024, expandedBytes: 80*1024*1024, sheets: 30, rows: 15000, columns: 150, cells: 400000, results: 60000, fuzzyPairs: 1000000 }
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
function equal(a:Cell,b:Cell,kind:Mapping['kind']) {
  const x=number(a),y=number(b)
  if(kind==='number'&&x!==null&&y!==null)return Math.abs(x-y)<=Number.EPSILON*4*Math.max(1,Math.abs(x),Math.abs(y))
  return norm(a)===norm(b)
}
function headerRole(s:string):string {
 const n=norm(s)
 if(/наименование|название|описание/.test(n))return 'name'
 if(/объем|количество|кол-во/.test(n))return 'quantity'
 if(/ед.*изм|единиц/.test(n))return 'unit'
 if(/^(№|no|n|номер)?\s*(п\/п|пп)$/.test(n))return 'ordinal'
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
 return {name:sheet.name,header:index+1,headers,preview:sheet.rows.slice(index+1,index+6),count:sheet.rows.length-index-1,identity:identity<0?0:identity,section,warnings:sheet.warnings}
}
export function mappings(old:SheetInfo,next:SheetInfo):Mapping[] {
 const used=new Set<number>();const result:Mapping[]=[]
 old.headers.forEach((label,i)=>{
  let found=next.headers.map((h,j)=>({h,j})).filter(v=>!used.has(v.j)&&norm(v.h)===norm(label))
  if(found.length!==1){const role=headerRole(label);found=next.headers.map((h,j)=>({h,j})).filter(v=>!used.has(v.j)&&headerRole(v.h)===role)}
  const j=found.length===1?found[0]!.j:-1
  if(j>=0)used.add(j)
  result.push({old:i,next:j,label,enabled:headerRole(label)!=='ordinal',kind:headerRole(label)==='quantity'?'number':'text'})
 })
 next.headers.forEach((label,j)=>{if(!used.has(j))result.push({old:-1,next:j,label,enabled:headerRole(label)!=='ordinal',kind:headerRole(label)==='quantity'?'number':'text'})})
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
function base(s:string){return norm(s).replace(/гост\s*[рp]?\s*[\d.\-]+/giu,' ').replace(/\b[bfwвф]\d+[\p{L}\d]*/giu,' ').replace(/\d+/g,' ').replace(/[^\p{L}\s]/gu,' ').replace(/\s+/g,' ').trim()}
function similarity(a:string,b:string):number {
 if(!a||!b)return 0;if(a===b)return 1
 const grams=(s:string)=>{const m=new Map<string,number>();for(let i=0;i<s.length-1;i++){const k=s.slice(i,i+2);m.set(k,(m.get(k)||0)+1)}return m}
 const x=grams(a),y=grams(b);let hit=0;for(const [k,v] of x)hit+=Math.min(v,y.get(k)||0)
 return 2*hit/Math.max(1,a.length+b.length-2)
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
 const used=new Set<number>();const matches=new Map<number,{i:number;method:string;score:number|null;review:boolean}>();const uncertainOld=new Set<number>(),uncertainNew=new Set<number>();const warnings:string[]=[]
 const cell=(r:Row,col:number)=>col<0?null:r.cells[col]??null
 const key=(r:Row)=>JSON.stringify([norm(r.section),norm(r.name)])
 const groups=new Map<string,number[]>();os.forEach((r,i)=>{{const k=key(r);if(!groups.has(k))groups.set(k,[]);groups.get(k)!.push(i)}})
 // Resolve identical duplicates by their entire selected content before considering edited names.
 ns.forEach((r,j)=>{const candidates=(groups.get(key(r))||[]).filter(i=>!used.has(i));const exact=candidates.find(i=>fields.every(f=>equal(cell(os[i]!,f.old),cell(r,f.next),f.kind)));if(exact!==undefined){used.add(exact);matches.set(j,{i:exact,method:'Совпадение содержания',score:1,review:false})}})
 const newCounts=new Map<string,number>();ns.forEach((r,j)=>{if(!matches.has(j))newCounts.set(key(r),(newCounts.get(key(r))||0)+1)})
 ns.forEach((r,j)=>{if(matches.has(j))return;const candidates=(groups.get(key(r))||[]).filter(i=>!used.has(i));if(norm(r.name)&&candidates.length===1&&newCounts.get(key(r))===1){used.add(candidates[0]!);matches.set(j,{i:candidates[0]!,method:'Наименование и раздел',score:1,review:false})}else if(candidates.length){candidates.forEach(i=>uncertainOld.add(i));uncertainNew.add(j)}})
 const remainingOld=os.map((_,i)=>i).filter(i=>!used.has(i)),remainingNew=ns.map((_,j)=>j).filter(j=>!matches.has(j))
 if(remainingOld.length*remainingNew.length>LIMITS.fuzzyPairs){
  warnings.push('Слишком много вариантов нечёткого сопоставления. Несопоставленные строки помечены для проверки; выберите более точное ключевое поле.')
  remainingOld.forEach(i=>uncertainOld.add(i));remainingNew.forEach(j=>uncertainNew.add(j))
 }else if(old&&next){
  const byOld=new Map<number,Array<{j:number;score:number}>>(),byNew=new Map<number,Array<{i:number;score:number}>>()
  const ob=os.map(r=>base(r.name)),nb=ns.map(r=>base(r.name))
  for(const i of remainingOld)for(const j of remainingNew){
   if(norm(os[i]!.section)!==norm(ns[j]!.section))continue
   const score=Math.max(similarity(norm(os[i]!.name),norm(ns[j]!.name)),similarity(ob[i]!,nb[j]!)*.96)
   if(score<threshold)continue
   if(!byOld.has(i))byOld.set(i,[]);byOld.get(i)!.push({j,score});if(!byNew.has(j))byNew.set(j,[]);byNew.get(j)!.push({i,score})
  }
  for(const [i,c] of byOld){c.sort((a,b)=>b.score-a.score);const best=c[0]!;const reverse=byNew.get(best.j)!;reverse.sort((a,b)=>b.score-a.score)
   if(!used.has(i)&&!matches.has(best.j)&&reverse[0]!.i===i&&(c.length===1||best.score-c[1]!.score>=.08)&&(reverse.length===1||best.score-reverse[1]!.score>=.08)){
    used.add(i);matches.set(best.j,{i,method:'Предполагаемое соответствие — проверьте',score:best.score,review:true})
   }else {uncertainOld.add(i);c.forEach(x=>uncertainNew.add(x.j))}
  }
 }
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
  result.push({oldFile:'',newFile:'',oldSheet:old?.name||'',newSheet:next?.name||'',oldRow:o?.index??null,newRow:n?.index??null,section:n?.section||o?.section||'',oldName:o?.name||'',newName:n?.name||'',status:review?'review':!o?'added':!n?'removed':changes.length?'changed':'same',method:method||(review?'Неоднозначное соответствие':!o?'Нет старой строки':!n?'Нет новой строки':''),score,changes})
 }
 ns.forEach((n,j)=>{const m=matches.get(j);emit(m?os[m.i]:undefined,n,m?.review||uncertainNew.has(j),m?.method,m?.score)})
 os.forEach((o,i)=>{if(!used.has(i))emit(o,undefined,uncertainOld.has(i))})
 return {rows:result,warnings}
}
