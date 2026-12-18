import {test} from 'node:test'
import assert from 'node:assert/strict'
import { blankFilters, filterSchedules, prepare, options, type ScheduleRow } from '../shared/ointo-schedule'
import { ointoSection, OINTO_SECTIONS } from '../shared/ointo'

const template:ScheduleRow={
  id:1,assetId:4,name:'Счётчик',equipmentCode:'URB-001',serialNumber:'00123',
  inventoryNumber:'00012',department:'ОИТО (архив, уточнить)',territory:'Москва',mol:'Петров И.И.',
  molId:42,type:'Поверка',typeId:1,intervalMonths:12,performed:'2026-01-01',due:'2026-12-17',
  reference:'АБ-001',suspended:false,linked:0
}
const entries=prepare({today:'2026-12-18',rows:[template,
  {...template,id:2,typeId:2,type:'Калибровка',due:'2026-12-18'},
  {...template,id:3,assetId:5,molId:43,department:'ОИТО',due:'2027-02-15'},
  {...template,id:4,assetId:6,molId:null,mol:null,department:null,due:null},
  {...template,id:5,assetId:7,department:'ОИТ',due:null,suspended:true},
  {...template,id:6,assetId:8,department:'ОИТ',due:'2027-03-01'}]})
const result=(f:Partial<ReturnType<typeof blankFilters>>={})=>filterSchedules(entries,{...blankFilters(),...f})
test('Пункт ОИТО и переход по URL',()=>{
  assert.equal(ointoSection('metrology'),'metrology')
  assert.equal(OINTO_SECTIONS.find(x=>x.key==='metrology')?.label,'Метрология')
  assert.equal(ointoSection('unknown'),'registry')
})
test('Несколько графиков одного прибора и все группы сроков',()=>{
  assert.deepEqual(result().counts,{all:6,late:1,soon:1,near:1,good:1,none:1,pause:1})
  const {counts,rows}=result({band:'soon',department:template.department!})
  assert.equal(counts.all,2);assert.deepEqual(rows.map(r=>r.id),[2])
})
test('Включительные границы и отсутствие сроков',()=>{
  assert.deepEqual(result({from:'2026-12-17',to:'2026-12-18'}).rows.map(r=>r.id),[1,2])
  assert.equal(result({to:'2027-12-31'}).rows.length,4)
  assert.equal(result({band:'pause'}).rows[0].id,5)
  assert.equal(result({descending:true}).rows.at(-1)?.due,null)
})
test('Номера, поиск по словам, различение МОЛ и подразделений',()=>{
  assert.equal(result({q:'счетчик 00123 урб'}).rows.length,0)
  assert.equal(result({q:'счетчик 00123 urb 00012 аб-001'}).rows.length,6)
  assert.equal(result({molId:'43',territory:'Москва'}).rows.length,1)
  assert.equal(options(entries,'molId').length,3)
  assert.equal(result({department:'ОИТО'}).rows.length,1)
  assert.equal(result({department:'ОИТ'}).rows.length,2)
  assert.equal(result({molId:'~'}).rows.length,1)
})
test('В Excel сохраняются все отобранные строки, даты и текстовые номера', async()=>{
  const {scheduleExcel}=await import('../shared/ointo-schedule-excel')
  const Excel=await import('exceljs')
  const book=new (Excel.default||Excel).Workbook()
  const rows=result({department:'ОИТ'}).rows
  const bytes=await scheduleExcel(rows,'2026-12-18')
  const input=new ArrayBuffer(bytes.byteLength)
  new Uint8Array(input).set(bytes)
  await book.xlsx.load(input)
  const page=book.worksheets[0]!
  assert.equal(page.rowCount,5)
  assert.equal(page.getCell('C4').value,'00012')
  assert.equal(page.getCell('K4').value instanceof Date,true)
  assert.equal(page.getCell('K5').value,null)
  assert.equal(page.getCell('E5').value,'ОИТ')
})
