import {z} from 'zod'
import {tripDay} from './utils/diagnostic-trips'
import {moscowDay} from './ointo-metrology'
const id=z.number().int().positive().max(2147483647)
const text=(n:number)=>z.string().trim().max(n).regex(/^[^\u0000-\u001f\u007f]*$/u,'Уберите управляющие символы')
const optional=(n:number)=>text(n).transform(s=>s||null)
function decimal(places:number,integer:number,quantity=false){
  return z.string().trim().transform(x=>x.replace(',','.'))
    .refine(x=>new RegExp('^\\d{1,'+integer+'}(?:\\.\\d{1,'+places+'})?$').test(x)&&(!quantity||/[1-9]/.test(x)),
      quantity?'Количество должно быть положительным, до 6 знаков после запятой':'Проверьте стоимость за единицу')
    .transform(s=>s.replace(/^0+(?=\d)/,'').replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,''))
}
const quantity=z.object({
  mode:z.literal('QUANTITY'),catalogItemId:id,lotNo:optional(120),quantity:decimal(6,14,true),
  unitCost:z.union([z.literal('').transform(()=>null),decimal(4,16)])
}).strict()
const serial=z.object({
  mode:z.literal('SERIAL'),catalogItemId:id,equipmentCode:text(255).min(1),serialNumber:optional(255),
  accounting:z.discriminatedUnion('mode',[
    z.object({mode:z.literal('none')}).strict(),
    z.object({mode:z.literal('existing'),id}).strict(),
    z.object({mode:z.literal('new'),inventoryNumber:text(255).min(1),
      initialCost:z.union([z.literal('').transform(()=>null),decimal(2,16)]),
      category:z.enum(['OS','TMC']).nullable()}).strict()
  ])
}).strict()
export const receiptSchema=z.object({
  requestKey:z.string().uuid().transform(s=>s.toLowerCase()),
  receivedOn:z.string().refine(d=>tripDay(d)&&d<=moscowDay(),'Проверьте дату поступления. Будущая дата недопустима.'),
  documentNo:optional(160),supplier:optional(512),
  note:z.string().trim().max(2000).regex(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]*$/u).transform(x=>x||null),
  locationId:id,molId:id.nullable(),holderId:id.nullable(),territoryId:id.nullable(),departmentId:id.nullable(),orgDepartmentId:id.nullable(),
  lines:z.array(z.discriminatedUnion('mode',[serial,quantity])).min(1).max(50)
}).strict().superRefine((doc,ctx)=>{
  const seen=new Set<string>()
  doc.lines.forEach((l,i)=>{
    const code=l.mode==='SERIAL'?l.equipmentCode:l.lotNo
    const key=l.mode+':'+code
    if(code&&seen.has(key))ctx.addIssue({code:'custom',path:['lines',i],message:'Код оборудования или номер партии повторяется'})
    seen.add(key)
  })
})
export type ReceiptInput=z.output<typeof receiptSchema>
export function problem(err:z.ZodError){
  const issue=err.issues[0]!
  const key=issue.path.at(-1)
  const where=issue.path[0]==='lines'&&typeof issue.path[1]==='number'?'Строка '+(issue.path[1]+1)+'. ':''
  const fields:Record<string,string>={catalogItemId:'Выберите номенклатуру',locationId:'Выберите место хранения',equipmentCode:'Укажите код оборудования',inventoryNumber:'Укажите инвентарный номер',id:'Выберите бухгалтерский объект',lines:'В документе должно быть от 1 до 50 позиций',documentNo:'Проверьте номер документа',supplier:'Проверьте поставщика',note:'Проверьте примечание'}
  return where+(issue.code==='custom'?issue.message:fields[String(key)]||'Проверьте заполнение полей')
}
export type ReceiptLineView={
  id:number;assetId:number|null;itemName:string;equipmentCode:string|null;serialNumber:string|null;inventoryNumber:string|null
  lotNo:string|null;symbol:string;quantity:string;unitCost:string|null;balance:string|null
}
export type ReceiptView={
  id:number;receivedOn:string;postedAt:string;documentNo:string|null;supplier:string|null;note:string|null
  actor:string;location:string;mol:string;holder:string;department:string;orgDepartment:string;territory:string;lines:ReceiptLineView[]
}
export type JournalPage={rows:ReceiptView[];total:number;page:number;size:number}
