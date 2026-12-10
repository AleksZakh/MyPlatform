/// <reference lib="webworker" />
import { readBook, bookInfo, report } from '../utils/lab-excel/workbook'
import { buildWorkspace, suggestRows, reconcile, readDecisions, type Workspace } from '../utils/lab-excel/reconciliation'
import { describe, LIMITS, type BookData, type Difference, type Plan } from '../utils/lab-excel/core'
const scope=self as unknown as DedicatedWorkerGlobalScope
let workspace:Workspace|undefined
let fingerprints:Array<{id:string;path:string;hash:string}>=[]
const digest=async(bytes:BufferSource)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(b=>b.toString(16).padStart(2,'0')).join('')
let books=new Map<string,BookData>(),result:Difference[]=[],warnings:string[]=[],baseWarnings:string[]=[],settings:string[]=[]
scope.onmessage=async({data})=>{
 const {requestId,type}=data;const send=(payload:object)=>scope.postMessage({requestId,...payload})
 try{
  if(type==='load'){
   books.clear();workspace=undefined;fingerprints=[];result=[];warnings=[];baseWarnings=[]
   if(!Array.isArray(data.files)||data.files.length>LIMITS.files)throw Error('Лимит: 40 файлов суммарно.')
   if(data.files.reduce((sum:number,f:any)=>sum+f.file.size,0)>LIMITS.totalBytes)throw Error('Общий размер файлов превышает 50 МиБ.')
   let cells=0;const info=[]
   for(let i=0;i<data.files.length;i++){
    const f=data.files[i];send({progress:`Чтение ${i+1} из ${data.files.length}: ${f.path}`})
    if(!/\.xlsx$/i.test(f.name))throw Error(`«${f.name}»: поддерживается XLSX. Сохраните старый XLS как XLSX.`)
    let book:BookData
    try{const buffer=await f.file.arrayBuffer();book=await readBook(f,buffer);fingerprints.push({id:f.id,path:f.path,hash:await digest(buffer)})}catch(e){throw Error(`${f.path}: ${(e as Error).message}`)}
    cells+=book.sheets.reduce((n,s)=>n+s.rows.reduce((a,r)=>a+r.length,0),0)
    if(cells>1000000)throw Error('Суммарно больше 1 000 000 ячеек. Уменьшите размер пакета.')
    books.set(f.id,book);info.push(bookInfo(book))
    for(const s of book.sheets)for(const w of s.warnings)warnings.push(`${f.path} / ${s.name}: ${w}`)
   }
   baseWarnings=[...warnings];send({done:true,books:info,warnings})
  }else if(type==='describe'){
   const sheet=books.get(data.bookId)?.sheets.find(s=>s.name===data.sheet)
   if(!sheet)throw Error('Лист не найден. Повторите предварительное сравнение.')
   send({done:true,sheet:describe(sheet,data.header)})
  }else if(type==='analyse'){
   workspace=undefined;result=[]
   const plans=data.plans as Plan[]
   if(!Array.isArray(plans))throw Error('Некорректные параметры сверки.')
   const signature=await digest(new TextEncoder().encode(JSON.stringify({version:3,files:fingerprints,plans})))
   workspace=buildWorkspace(books,plans,signature)
   warnings=[...baseWarnings,...workspace.warnings]
   send({done:true,workspace,warnings})
  }else if(type==='suggest'){
   if(!workspace)throw Error('Сначала разберите разделы ведомостей.')
   result=[]
   const suggestions=suggestRows(workspace,data.choices,data.fixed||[])
   send({done:true,...suggestions})
  }else if(type==='restore'){
   if(!workspace)throw Error('Сначала разберите разделы ведомостей.')
   send({done:true,decisions:readDecisions(workspace,data.decisions)})
  }else if(type==='reconcile'){
   if(!workspace)throw Error('Сначала разберите разделы ведомостей.')
   result=[];result=reconcile(workspace,data.choices,data.groups)
   const pending=result.filter(r=>r.matchState==='pending').length
   warnings=[...baseWarnings,...workspace.warnings,...(pending?[`Не подтверждено соответствие ${pending} строк. Выгрузка является предварительной; проверьте отмеченные позиции.`]:[])]
   settings=['Сначала согласованы разделы, затем сопоставлены позиции. Идентификатор — дополнительное описание, не уникальный код.',`Файлы и настройки: ${workspace.signature}`,`Строки с неподтверждённым соответствием: ${pending}.`]
   for(const choice of data.choices){const section=workspace.sections.find(s=>s.id===choice.next)!;settings.push(`Раздел: ${section.file} / ${section.sheet} / ${section.title} ← ${choice.old.map((id:string)=>workspace!.sections.find(s=>s.id===id)?.title).join(' + ')||'Новый раздел'}`)}
   for(const g of data.groups.filter((v:any)=>v.state==='confirmed'))settings.push(`Подтверждено: ${g.old.join(' + ')||'Нет исходной'} → ${g.next.join(' + ')||'Удаление'}; ${g.aggregate?'суммирование объёмов':'без суммирования'}.`)
   send({done:true,rows:result,warnings})
  }else if(type==='export'){
   const buffer=await report(result,warnings,settings);scope.postMessage({requestId,done:true,buffer},[buffer])
  }else throw Error('Неизвестная операция.')
 }catch(e){if(type==='load')books.clear();if(['analyse','suggest','reconcile'].includes(type))result=[];send({error:(e as Error).message||'Не удалось обработать книгу.'})}
}
