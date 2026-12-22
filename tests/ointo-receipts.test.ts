import test from 'node:test'
import assert from 'node:assert/strict'
import {receiptSchema,problem} from '../shared/ointo-receipts'

const unit={mode:'SERIAL',catalogItemId:1,equipmentCode:' OITO-001 ',serialNumber:'',
  accounting:{mode:'new',inventoryNumber:'00005',initialCost:'0080,20',category:'OS'}}
const lot={mode:'QUANTITY',catalogItemId:2,lotNo:'',quantity:'012,350000',unitCost:'3,0150'}
const doc={requestKey:'af738413-cc96-4a7c-a1ca-9aa99de8e3ce',receivedOn:'2024-02-29',supplier:'',documentNo:' 001 ',note:'',
  molId:42,holderId:null,locationId:1,territoryId:null,departmentId:null,orgDepartmentId:null,lines:[unit,lot]}
const invalid=(data:unknown)=>assert.equal(receiptSchema.safeParse(data).success,false)
test('Смешанное поступление сохраняет ведущие нули номеров и точность сумм',()=>{
  const result=receiptSchema.parse(doc)
  assert.equal(result.documentNo,'001')
  assert.equal(result.supplier,null)
  assert.deepEqual(result.lines[0],{...unit,equipmentCode:'OITO-001',serialNumber:null,accounting:{...unit.accounting,initialCost:'80.2'}})
  assert.deepEqual(result.lines[1],{...lot,quantity:'12.35',unitCost:'3.015',lotNo:null})
})
test('У партии положительное количество, нет инвентарного номера и кода экземпляра',()=>{
  for(const quantity of ['','0','0,000000','-1','1e2','0,0000001','100000000000000','NaN',1])
    invalid({...doc,lines:[{...lot,quantity}]})
  for(const extra of [{inventoryNumber:'1'},{equipmentCode:'A'},{accounting:{mode:'none'}},{unitCost:'1,12345'},{unitCost:'-1'}])
    invalid({...doc,lines:[{...lot,...extra}]})
  assert.ok(receiptSchema.safeParse({...doc,lines:[{...lot,quantity:'0,000001',unitCost:'0'}]}).success)
})
test('У экземпляра обязателен код, бухгалтерский объект можно указать отдельно',()=>{
  for(const extra of [{equipmentCode:' '},{quantity:'2'},{accounting:{mode:'existing',id:0}},
    {accounting:{...unit.accounting,initialCost:'1,001'}}])invalid({...doc,lines:[{...unit,...extra}]})
  for(const accounting of [{mode:'none'},{mode:'existing',id:1}])
    assert.ok(receiptSchema.safeParse({...doc,lines:[{...unit,accounting}]}).success)
})
test('Поступление требует место, дату и ключ запроса, автор и остаток задаются на сервере',()=>{
  for(const extra of [{actorId:2},{requestKey:'bad'},{receivedOn:'2025-02-29'},{receivedOn:'2199-01-01'},
    {locationId:null},{holderId:-1},{lines:[{...lot,balance:'50'}]}])invalid({...doc,...extra})
})
test('От 1 до 50 строк, повтор кода или явной партии выделяется по номеру строки',()=>{
  invalid({...doc,lines:[]})
  invalid({...doc,lines:Array(51).fill(lot)})
  assert.ok(receiptSchema.safeParse({...doc,lines:Array(50).fill(lot)}).success)
  for(const lines of [[unit,{...unit,equipmentCode:'OITO-001'}],[{...lot,lotNo:'П1'},{...lot,lotNo:' П1 '}]]){
    const parsed=receiptSchema.safeParse({...doc,lines})
    assert.equal(parsed.success,false)
    if(!parsed.success)assert.match(problem(parsed.error),/^Строка 2\./)
  }
})
