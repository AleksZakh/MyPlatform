import type { Entry } from './ointo-schedule'
import { displayRegistryDate } from './ointo-registry'

export async function scheduleExcel(rows:Entry[],today:string){
  const mod=await import('exceljs')
  const book=new (mod.default||mod).Workbook()
  const sheet=book.addWorksheet('Метрология',{views:[{state:'frozen',xSplit:1,ySplit:3}],
    pageSetup:{orientation:'landscape',paperSize:9,fitToPage:true,fitToWidth:1,fitToHeight:0,printTitlesRow:'1:3'}})
  const widths=[42,21,21,24,32,22,32,19,18,20,20,28,25,16]
  sheet.columns=widths.map(width=>({width}))
  sheet.mergeCells('A1:N1')
  sheet.getCell('A1').value='ОИТО   /   Метрология'
  sheet.mergeCells('A2:N2')
  sheet.getCell('A2').value='На '+displayRegistryDate(today)+'     •     Графиков в выборке — '+rows.length
  const header=sheet.addRow(['Оборудование','Код оборудования','Инв. номер','Заводской номер','Подразделение','Территория','МОЛ','Обслуживание','Период, мес.','Проведено','Следующий срок','Состояние','Номер документа','Вложений'])
  const fill=(argb:string)=>({type:'pattern' as const,pattern:'solid' as const,fgColor:{argb:'FF'+argb}})
  for(const n of [1,2,3]){
    const line=sheet.getRow(n)
    line.height=n===2?22:29
    line.eachCell(c=>{
      c.fill=fill(n===1?'193B62':n===2?'EAF2FD':'275C96')
      c.font={name:'Calibri',size:n===1?15:11,bold:n!==2,color:{argb:n===2?'FF193B62':'FFFFFFFF'}}
      c.alignment={vertical:'middle',indent:1}
    })
  }
  sheet.autoFilter={from:'A3',to:{row:header.number+rows.length,column:widths.length}}
  const colors:Record<string,string>={late:'FFE5E5',soon:'FFEDDA',near:'FFF5C8',good:'E1F6EA',none:'EDF1F6',pause:'EDF1F6'}
  for(const r of rows){
    const line=sheet.addRow([r.name,r.equipmentCode,r.inventoryNumber,r.serialNumber,r.department,r.territory,r.mol,
      r.type,r.intervalMonths,r.performed?new Date(r.performed):null,r.due?new Date(r.due):null,r.status.label,r.reference,r.linked])
    line.height=32
    line.eachCell((c,i)=>{
      c.alignment={vertical:'middle',wrapText:true}
      if(i===10||i===11)c.numFmt='dd.mm.yyyy'
      if(i===12)c.fill=fill(colors[r.status.tone]||'EDF1F6')
      else if(line.number%2===0)c.fill=fill('F4F8FC')
    })
  }
  return new Uint8Array(await book.xlsx.writeBuffer())
}
