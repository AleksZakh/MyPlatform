import { createError } from 'h3'
import ExcelJS from 'exceljs'
import { PassThrough } from 'node:stream'
import type { Prisma, PrismaClient } from '@prisma/client'
import { availableRegistryColumns, registryTableColumns, type RegistryRow, type RegistryColumnKey } from '~~/shared/lab-reviewed-documents/registry'
import { registrySelect, registryRow } from './registry'
import { exportCell } from './workbook'

function invalid(message: string, statusCode = 400): never {
  throw createError({ statusCode, message, data: { message } })
}

export function exportColumns(mode: unknown, selection: unknown, admin: boolean) {
  if (mode === 'all' && selection === undefined)
    return { visible: false, columns: availableRegistryColumns(true, admin) }
  if (mode !== 'visible' || typeof selection !== 'string' || !selection || selection.length > 512)
    return invalid('Укажите столбцы Excel.')
  const keys = selection.split(',')
  if (new Set(keys).size !== keys.length) return invalid('Столбцы не должны повторяться.')
  const allowed = registryTableColumns(true, admin)
  const columns = keys.map(key => allowed.find(c => c.key === key) ?? invalid('Поле недоступно для выгрузки.', 403))
  return { visible: true, columns }
}

function visibleCell(row: RegistryRow, key: RegistryColumnKey) {
  if (key !== 'materials') return exportCell(row, key)
  return row.materials?.map(m =>
    `${m.position}. ${m.material?.name || '—'} → ${m.manufacturer?.name || '—'}`
  ).join('\n') || '—'
}

// Release each row after writing it. Only the current database page and zipped output stay in memory.
export async function writeRegistry(db: PrismaClient, where: Prisma.LabReviewedDocumentWhereInput,
  spec: ReturnType<typeof exportColumns>, admin: boolean) {
  const output = new PassThrough()
  const chunks: Buffer[] = []
  output.on('data', chunk => chunks.push(chunk))
  const book = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: output, useStyles: true, useSharedStrings: false })
  const { columns, visible } = spec
  const materials = !visible || columns.some(c => c.key === 'materials')
  function sheet(name: string, labels: string[], widths: number[]) {
    const s = book.addWorksheet(name, { views: [{state:'frozen',ySplit:1}] })
    s.columns = labels.map((header,i) => ({header,width:widths[i]}))
    s.autoFilter = {from:{row:1,column:1},to:{row:1,column:labels.length}}
    const top = s.getRow(1)
    top.height = 35
    top.font = {bold:true,color:{argb:'FFFFFFFF'}}
    top.fill = {type:'pattern',pattern:'solid',fgColor:{argb:'FF38556C'}}
    top.alignment = {wrapText:true,vertical:'middle'}
    top.commit()
    let n = 1
    return (cells:(string|number)[]) => {
      if (++n > 1048576 || cells.some(c=>typeof c==='string' && c.length>32767))
        invalid('Превышен размер листа или ячейки Excel. Уточните фильтр.',422)
      const row = s.addRow(cells)
      row.alignment = {wrapText:true,vertical:'top'}
      row.commit()
    }
  }
  try {
    const add = sheet('Реестр', columns.map(c=>visible && c.key==='materials' ? 'Материалы и производители' : c.label),
      columns.map(c=>c.key==='materials'?55:Math.max(14,Math.round(c.width/7))))
    const addLine = visible ? null : sheet('Компоненты',['ID документа','Позиция','Материал','Производитель'],[16,13,55,55])
    const select = registrySelect(true,admin)
    let cursor: number | undefined
    for (;;) {
      const batch: Array<{id:number;incomingDate:Date;object:{name:string}}> = await db.labReviewedDocument.findMany({
        where, orderBy:[{createdAt:'desc'},{id:'desc'}], take:250,
        ...(cursor?{cursor:{id:cursor},skip:1}:{}),
        select:{...select,materials:materials?select.materials:false}
      })
      for (const entry of batch) {
        const row = registryRow(entry) as unknown as RegistryRow
        add(columns.map(c=>visible?visibleCell(row,c.key):exportCell(row,c.key)))
        if(addLine) for (const m of row.materials||[]) addLine([row.id,m.position,m.material?.name||'—',m.manufacturer?.name||'—'])
      }
      if (batch.length < 250) break
      cursor = batch[batch.length-1]!.id
    }
    await book.commit()
    return Buffer.concat(chunks)
  } catch (e) {
    output.destroy()
    throw e
  }
}
