import ExcelJS from 'exceljs'
import { STATE } from './reconciliation'
import { LIMITS, STATUS, describe, type Cell, type BookData, type BookInfo, type Difference } from './core'
export function validateZip(buffer:ArrayBuffer) {
 const v=new DataView(buffer);let end=-1
 for(let p=v.byteLength-22;p>=Math.max(0,v.byteLength-65557);p--)if(v.getUint32(p,true)===0x06054b50){end=p;break}
 if(end<0)throw Error('Файл не является обычной книгой XLSX или повреждён.')
 const count=v.getUint16(end+10,true),size=v.getUint32(end+12,true),offset=v.getUint32(end+16,true)
 if(v.getUint16(end+4,true)||v.getUint16(end+6,true)||count===65535||count>15000||offset+size>end)throw Error('Неподдерживаемая структура XLSX.')
 let p=offset,expanded=0
 for(let i=0;i<count;i++){
  if(p+46>v.byteLength||v.getUint32(p,true)!==0x02014b50)throw Error('Повреждена структура XLSX.')
  if(v.getUint16(p+8,true)&1)throw Error('Защищённые паролем книги не поддерживаются.')
  expanded+=v.getUint32(p+24,true)
  if(expanded>LIMITS.expandedBytes)throw Error('Распакованная книга слишком велика (лимит 80 МиБ). Разделите её на части.')
  p+=46+v.getUint16(p+28,true)+v.getUint16(p+30,true)+v.getUint16(p+32,true)
 }
 if(p!==offset+size)throw Error('Повреждён каталог XLSX.')
}
function value(input:any,warnings:Set<string>):Cell {
 if(input==null)return null
 if(input instanceof Date)return new Intl.DateTimeFormat('ru-RU',{timeZone:'UTC',day:'2-digit',month:'2-digit',year:'numeric'}).format(input)
 if(typeof input==='number'||typeof input==='string')return input
 if(typeof input==='boolean')return input?'Да':'Нет'
 if(input.richText)return input.richText.map((v:any)=>v.text).join('')
 if(input.formula||input.sharedFormula){
  if(input.result!==undefined&&input.result!==null)return value(input.result,warnings)
  warnings.add('Есть формулы без сохранённого результата. Пересчитайте и сохраните книгу в Excel; сейчас показан текст формулы.')
  return `[Нет результата формулы: ${input.formula||input.sharedFormula}]`
 }
 if(input.error)return String(input.error)
 if(input.text!==undefined)return String(input.text)
 return String(input)
}
export async function readBook(input:{id:string;name:string;path:string},buffer:ArrayBuffer):Promise<BookData> {
 if(buffer.byteLength>LIMITS.fileBytes)throw Error('Файл превышает 10 МиБ.')
 validateZip(buffer)
 const workbook=new ExcelJS.Workbook()
 await workbook.xlsx.load(buffer as any)
 if(workbook.worksheets.length>LIMITS.sheets)throw Error('В книге больше 30 листов.')
 let count=0
 const sheets=workbook.worksheets.map(sheet=>{
  if(sheet.rowCount>LIMITS.rows||sheet.columnCount>LIMITS.columns)throw Error(`Лист «${sheet.name}» превышает лимит 15 000 строк или 150 столбцов.`)
  const warnings=new Set<string>();const rows:Cell[][]=[];const formulas:Record<string,string>={}
  sheet.eachRow({includeEmpty:false},(row,index)=>{
   const cells:Cell[]=[]
   row.eachCell({includeEmpty:false},(c,col)=>{
    const val=value(c.value,warnings)
    if(c.formula)formulas[`${index}:${col-1}`]='='+c.formula
    if(typeof val==='string'&&val.length>16000)throw Error('Ячейка содержит больше 16 000 символов.')
    if(val!==null&&val!=='')cells[col-1]=val
   })
   if(cells.length){while(rows.length<index-1)rows.push([]);rows[index-1]=Array.from({length:cells.length},(_,i)=>cells[i]??null);count+=cells.length}
   if(count>LIMITS.cells)throw Error('В книге больше 400 000 ячеек данных. Разделите её на части.')
  })
  if(sheet.state!=='visible')warnings.add('Лист скрыт в исходной книге; он включён в сверку.')
  return {name:sheet.name,rows,warnings:[...warnings],formulas}
 })
 return {id:input.id,name:input.name,path:input.path,sheets}
}
export function bookInfo(book:BookData):BookInfo {
 return {...book,sheets:book.sheets.map(s=>s.rows.length?describe(s):({name:s.name,header:1,headers:[],preview:[],count:0,identity:0,section:-1,warnings:['Пустой лист: строк данных нет.']}))}
}
export async function report(rows:Difference[],warnings:string[],settings:string|string[]):Promise<ArrayBuffer> {
 const book=new ExcelJS.Workbook();book.creator='Space';book.created=new Date()
 const colors={same:'FFFFFFFF',changed:'FFFFF0B3',added:'FFD9EAFE',removed:'FFE2E8F0',review:'FFF0DEFF'}
 // Current rows and all current columns are retained in a dedicated sheet
 // per file/sheet pair. Original workbook colours are not evidence of edits.
 const grouped=new Map<number,Difference[]>()
 for(const r of rows)if(r.newRow!==null&&r.newHeaders){const key=r.planIndex||0;if(!grouped.has(key))grouped.set(key,[]);grouped.get(key)!.push(r)}
 let sheetNumber=0
 for(const current of grouped.values()){
  const first=current[0]!,headers=first.newHeaders!,s=book.addWorksheet(`Новая ведомость ${++sheetNumber}`)
  const allHeaders=[...headers,'Сопоставление','Изменения','Исходные позиции','Группа / примечание']
  s.addRow([`${first.newFile} / ${first.newSheet}`]);s.addRow(allHeaders);s.views=[{state:'frozen',ySplit:2}]
  s.getRow(2).font={bold:true,color:{argb:'FFFFFFFF'}};s.getRow(2).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF344B5E'}};s.getRow(2).alignment={wrapText:true}
  let section=''
  for(const item of current){
   if(item.section!==section){section=item.section;const heading=s.addRow([section]);s.mergeCells(heading.number,1,heading.number,allHeaders.length);heading.font={bold:true};heading.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFDDE8F1'}}}
   const r=s.addRow([...Array.from({length:headers.length},(_,i)=>item.newValues?.[i]??''),item.matchState?STATE[item.matchState]:'',STATUS[item.status],(item.oldRefs||[]).join('\n').slice(0,30000),item.groupNote||''])
   r.eachCell({includeEmpty:true},c=>{c.alignment={wrapText:true,vertical:'top'};c.font={color:{argb:'FF172338'}};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:item.status==='added'?colors.added:'FFFFFFFF'}}})
   if(item.matchState==='pending')r.getCell(headers.length+1).fill={type:'pattern',pattern:'solid',fgColor:{argb:colors.review}}
   for(const col of item.changedColumns||[]){
    const cell=r.getCell(col+1),change=item.changes.find(c=>c.column===col)
    const delta=change?.delta
    cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:delta!=null&&delta>0?'FFC8F1D2':delta!=null&&delta<0?'FFFFCBCB':'FFFFE392'}}
    cell.font={bold:true,color:{argb:'FF172338'}}
    cell.note=[`Было: ${String(change?.before??'—')}`,item.matchState?STATE[item.matchState]:'',...(item.oldRefs||[]),item.groupNote||''].filter(Boolean).join('\n').slice(0,30000)
   }
  }
  s.columns.forEach((c,i)=>{c.width=/наименование|описание|идентификатор|формула|исходные|примечание/i.test(allHeaders[i]||'')?50:22})
 }
 const positions=book.addWorksheet('Сверка позиций')
 const positionHeaders=['Пункт новой ведомости','Пункт старой ведомости','Статус','Наименование старое','Наименование новое','Ед. изм. старые','Ед. изм. новые','Объём старый','Объём новый','Разница объёма','Раздел новой ведомости / удалённой позиции','Старый файл','Новый файл','Старый лист','Новый лист','Строка Excel старая','Строка Excel новая','Способ сопоставления','Подтверждение пары','Группа / примечание','Описание исходное','Описание новое','Исходные позиции']
 positions.addRow(positionHeaders);positions.views=[{state:'frozen',xSplit:3,ySplit:1}]
 for(const row of rows){
  const r=positions.addRow([row.newItem,row.oldItem,STATUS[row.status],row.oldName,row.newName,row.oldUnit??'',row.newUnit??'',row.oldQuantity??'',row.newQuantity??'',row.quantityDelta??'',row.section,row.oldFile,row.newFile,row.oldSheet,row.newSheet,row.oldRow,row.newRow,row.method,row.matchState?STATE[row.matchState]:'',row.groupNote||'',(row.oldDescription||'').slice(0,16000),(row.newDescription||'').slice(0,16000),(row.oldRefs||[]).join('\n').slice(0,30000)])
  r.eachCell({includeEmpty:true},cell=>{cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:colors[row.status]}};cell.font={color:{argb:'FF172338'}};cell.alignment={vertical:'top',wrapText:true}})
  const mark=(col:number,color:string)=>{r.getCell(col).fill={type:'pattern',pattern:'solid',fgColor:{argb:color}};r.getCell(col).font={bold:true,color:{argb:'FF172338'}}}
  if(row.nameChanged)mark(5,'FFFFE392')
  if(row.unitChanged)mark(7,'FFFFE392')
  if(row.quantityChanged){const color=row.quantityDelta===null?'FFFFE392':row.quantityDelta>0?'FFC8F1D2':row.quantityDelta<0?'FFFFCBCB':'FFFFE392';mark(9,color);mark(10,color)}
 }
 positions.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};positions.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF344B5E'}};positions.getRow(1).alignment={wrapText:true,vertical:'top'}
 positions.autoFilter={from:{row:1,column:1},to:{row:Math.max(1,positions.rowCount),column:positionHeaders.length}}
 positions.columns.forEach((c,i)=>{c.width=[3,4].includes(i)?65:[10,11,12,17].includes(i)?40:19})
 const headers=['Старый файл','Новый файл','Старый лист','Новый лист','Строка старая','Строка новая','Раздел','Статус','Сопоставление','Схожесть, %','Наименование старое','Наименование новое','Поле','Было','Стало','Изменение числа','Подтверждение пары','Группа / примечание']
 const sheet=book.addWorksheet('Результат сверки');sheet.addRow(headers)
 sheet.views=[{state:'frozen',ySplit:1}]

 for(const row of rows)for(const change of row.changes.length?row.changes:[null]){
  const r=sheet.addRow([row.oldFile,row.newFile,row.oldSheet,row.newSheet,row.oldRow,row.newRow,row.section,STATUS[row.status],row.method,row.score===null?'':Math.round(row.score*100),row.oldName,row.newName,change?.field||'',change?.before??'',change?.after??'',change?.delta??'',row.matchState?STATE[row.matchState]:'',row.groupNote||''])
  r.eachCell({includeEmpty:true},cell=>{cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:colors[row.status]}};cell.font={color:{argb:'FF172338'}};cell.alignment={vertical:'top',wrapText:true}})
  if(change&&row.status!=='review'&&row.status!=='removed')r.getCell(15).fill={type:'pattern',pattern:'solid',fgColor:{argb:change.delta===null?'FFFFE392':change.delta>0?'FFC8F1D2':change.delta<0?'FFFFCBCB':'FFFFE392'}}
 }
 sheet.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};sheet.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF344B5E'}}
 sheet.autoFilter={from:{row:1,column:1},to:{row:Math.max(1,sheet.rowCount),column:headers.length}}
 sheet.columns.forEach((c,i)=>{c.width=[0,1,10,11,12,13,14].includes(i)?38:18})
 const note=book.addWorksheet('Параметры и замечания');note.columns=[{width:110}]
 note.addRow(['Сверка таблиц Excel — Space']);note.addRow(['Листы «Новая ведомость»: все новые столбцы, порядок позиций и номера пунктов. Оформление отчёта создаётся заново; исходные заливки, объединения, изображения и макросы не копируются. Количества представлены сохранёнными значениями; в столбце формулы расчёта сохранён её текст без выполнения.'])
 note.addRow(['«Подтверждение пары» и «Изменения» независимы. Неподтверждённые пары — предположения. В группах сумма рассчитывается только после явного выбора пользователя; значения не распределяются по отдельным новым строкам автоматически.'])
 for(const setting of (Array.isArray(settings)?settings:[settings]))note.addRow([setting]);note.addRow(['Отчёт включает все результаты, независимо от фильтра на экране. «Сверка позиций»: порядок и номера пунктов новой ведомости, затем удалённые/несопоставленные старые позиции. «Результат сверки»: подробные изменения всех выбранных полей.'])
 note.addRow(['Номера пунктов взяты из исходных ведомостей, а не из номеров строк Excel. Перенумерация сама по себе не является изменением. Пустой номер означает отсутствие пункта или нераспознанный столбец.'])
 note.addRow(['При изменении единицы измерения разница объёма не вычисляется. Фиолетовые позиции требуют проверки соответствия; выделение ячеек показывает отличия значений, но не подтверждает спорную пару.'])
 note.addRow(['Жёлтый — изменено; синий — добавлено; серый — удалено; фиолетовый — требуется проверка. Зелёное/красное новое число — увеличение/уменьшение.'])
 for(const warning of warnings)note.addRow([warning])
 note.eachRow(r=>{r.alignment={wrapText:true,vertical:'top'}})
 const bytes=await book.xlsx.writeBuffer();return Uint8Array.from(bytes as any).buffer
}
