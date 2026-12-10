/// <reference lib="webworker" />
import { readBook, bookInfo, report } from '../utils/lab-excel/workbook'
import { compareSheet, describe, LIMITS, type BookData, type Difference, type Plan } from '../utils/lab-excel/core'
const scope=self as unknown as DedicatedWorkerGlobalScope
let books=new Map<string,BookData>(),result:Difference[]=[],warnings:string[]=[],baseWarnings:string[]=[],settings:string[]=[]
scope.onmessage=async({data})=>{
 const {requestId,type}=data;const send=(payload:object)=>scope.postMessage({requestId,...payload})
 try{
  if(type==='load'){
   books.clear();result=[];warnings=[];baseWarnings=[]
   if(!Array.isArray(data.files)||data.files.length>LIMITS.files)throw Error('Лимит: 40 файлов суммарно.')
   if(data.files.reduce((sum:number,f:any)=>sum+f.file.size,0)>LIMITS.totalBytes)throw Error('Общий размер файлов превышает 50 МиБ.')
   let cells=0;const info=[]
   for(let i=0;i<data.files.length;i++){
    const f=data.files[i];send({progress:`Чтение ${i+1} из ${data.files.length}: ${f.path}`})
    if(!/\.xlsx$/i.test(f.name))throw Error(`«${f.name}»: поддерживается XLSX. Сохраните старый XLS как XLSX.`)
    let book:BookData
    try{book=await readBook(f,await f.file.arrayBuffer())}catch(e){throw Error(`${f.path}: ${(e as Error).message}`)}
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
  }else if(type==='compare'){
   result=[]
   const plans=data.plans as Plan[]
   if(!Array.isArray(plans)||!plans.length||plans.length>LIMITS.files*LIMITS.sheets)throw Error('Нет корректных пар для сравнения.')
   if(!Number.isFinite(data.threshold)||data.threshold<.5||data.threshold>.99)throw Error('Некорректный порог схожести.')
   const seenOld=new Set<string>(),seenNew=new Set<string>();const nextWarnings=[...baseWarnings];let changes=0
   for(let i=0;i<plans.length;i++){
    const p=plans[i]!,o=books.get(p.oldId),n=books.get(p.newId)
    const old=o?.sheets.find(s=>s.name===p.oldSheet),next=n?.sheets.find(s=>s.name===p.newSheet)
    if((p.oldSheet&&!old)||(p.newSheet&&!next)||(!old&&!next))throw Error('Некорректная пара листов.')
    for(const [set,id,sheet] of [[seenOld,p.oldId,p.oldSheet],[seenNew,p.newId,p.newSheet]] as const)if(sheet){const key=JSON.stringify([id,sheet]);if(set.has(key))throw Error('Лист включён в сравнение дважды. Исправьте пары.');set.add(key)}
    send({progress:`Сравнение ${i+1} из ${plans.length}: ${p.newSheet||p.oldSheet}`})
    if(!old?.rows.length&&!next?.rows.length){nextWarnings.push(`${o?.path||''} → ${n?.path||''}: пустые листы «${p.oldSheet||p.newSheet}», сравнивать строки нечего.`);continue}
    const compared=compareSheet(old?.rows.length?old:undefined,next?.rows.length?next:undefined,p,data.threshold)
    for(const row of compared.rows){row.oldFile=o?.path||'';row.newFile=n?.path||'';changes+=Math.max(1,row.changes.length);result.push(row)}
    nextWarnings.push(...compared.warnings.map(w=>`${p.oldSheet} → ${p.newSheet}: ${w}`))
    if(result.length>LIMITS.results||changes>100000)throw Error('Отчёт слишком велик (60 000 строк / 100 000 изменений). Сравните меньший пакет.')
   }
   for(const b of books.values())for(const s of b.sheets){const key=JSON.stringify([b.id,s.name]);if(!seenOld.has(key)&&!seenNew.has(key))nextWarnings.push(`Исключён из сравнения: ${b.path} / ${s.name}.`)}
   settings=[`Порог похожести: ${data.threshold}. Сопоставление по содержанию, номеру пункта и контексту независимо от положения строки. Марка, характеристики и объём сравниваются по полным значениям. Неоднозначные пары требуют проверки.`]
   for(const p of plans){
    settings.push(`${books.get(p.oldId)?.path||'—'} / ${p.oldSheet||'—'} → ${books.get(p.newId)?.path||'—'} / ${p.newSheet||'—'}; строки заголовков: ${p.oldHeader} → ${p.newHeader}; ключевые столбцы: ${p.oldKey+1} → ${p.newKey+1}`)
    for(const f of p.fields.filter(v=>v.enabled))settings.push(`Поле «${f.label}»: старый столбец ${f.old<0?'нет':f.old+1}, новый ${f.next<0?'нет':f.next+1}; ${f.kind==='number'?'число':'текст / дата / реквизит'}.`)
   }
   warnings=nextWarnings;send({done:true,rows:result,warnings})
  }else if(type==='export'){
   const buffer=await report(result,warnings,settings);scope.postMessage({requestId,done:true,buffer},[buffer])
  }else throw Error('Неизвестная операция.')
 }catch(e){if(type==='load')books.clear();if(type==='compare')result=[];send({error:(e as Error).message||'Не удалось обработать книгу.'})}
}
