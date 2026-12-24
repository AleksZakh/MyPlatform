import {Prisma,type PrismaClient} from '@prisma/client'
import {fail,type DB} from '../lab/duplicates/catalog'
import {registry,resolve,type Adapter} from './sources'
import type {LinkCount,LinkScope} from '~~/shared/data-admin/types'
import {fingerprint} from './service'

// The client chooses only logical targets from the server-generated plan.
// These counts do not influence the compulsory graph used by a merge.
const legacy:Record<string,string>={
  objects:'TestObject',locations:'TestLocation',materials:'Material',organizations:'LabReviewCounterparty',
  plps:'Plp',inspectors:'Inspector',types:'LabReviewDocumentType',contracts:'LabReviewContract',layers:'LabReviewConstructionLayer'
}
const roles:Record<string,string>={
 RrdSecondaryManufacturer:'Дополнительные производители',LabReviewSupplierManufacturer:'Поставщики и производители',
 LabReviewMaterialManufacturer:'Материалы и производители',LabReviewDocumentTypeMaterial:'Материалы по кодам',
 LabReviewedDocumentMaterial:'Составы РРД',RrdAdditionalObject:'Дополнительные объекты',RrdObjectPreference:'Настройки карточек',
 LabReviewContractObject:'Договоры по объектам',LabReviewObjectCounterparty:'Организации по объектам',
 LabReviewedDocumentReviewer:'Исполнители документов',LabReviewedDocumentAttachment:'Вложения РРД',
 RrdOrganizationAlias:'Варианты названия',RrdConcreteSpec:'Параметры бетона',
 DiagnosticContractStructure:'Сооружения по договорам',DiagnosticTripStructure:'Сооружения в командировках',
 DiagnosticTripParticipant:'Участники командировок',DiagnosticWorklogBook:'Журналы работ',DiagnosticTripCompletion:'Выполнение командировок',
 UptsProjectObject:'Объекты по проектам',UptsPropertyRight:'Имущественные права',UptsCaseObject:'Объекты дела',
 UptsPayment:'Платежи',UptsCompensation:'Компенсации',UptsCaseCourtCase:'Судебные дела',UptsCaseDocument:'Документы дела',
 UptsWorkTemplateItem:'Строки шаблонов',UptsCaseAssignment:'Назначения по делам',
 OintoAssetAssignment:'Закрепления имущества',OintoAssetAttachment:'Вложения имущества',OintoAssetComposition:'Состав имущества',
 SpaceGroupUser:'Участники групп Space',SpaceGroupDomain:'Группы Space и AD',DirectoryDepartmentMapping:'Сопоставления подразделений',
 LibraryBookCategory:'Книги по категориям',LibraryVideoCategory:'Видео по категориям'
}
const unitOf=(name:string)=>/^(Lab|Rrd)/.test(name)?'УЛК':name.startsWith('Diagnostic')?'ОДИС':
  name.startsWith('Ointo')?'ОИНТО':name.startsWith('Upts')?'УПТС':name.startsWith('Library')?'Библиотека':'Общие справочники'
const root=(s:Adapter)=>s.merge?legacy[s.merge]!:s.key.split('.')[0]!
const models=Prisma.dmmf.datamodel.models
const meta=(name:string)=>models.find(m=>m.name===name)
function available(){
  const targets=new Map(Object.entries(roles).map(([key,label])=>[key,{key,label,unit:unitOf(key)}]))
  for(const s of registry().values()){
    const key=root(s)
    if(!targets.has(key))targets.set(key,{key,label:s.label,unit:s.unit})
  }
  return targets
}
export function linkScope(s:Adapter):LinkScope{
  const known=available()
  const roots=s.key==='organizations'?[root(s),'Manufacturer']:[root(s)]
  const adjacent=new Set(roots.flatMap(m=>meta(m)?.fields.filter(f=>f.kind==='object').map(f=>f.type)||[]))
  const possible=[...known.values()].filter(t=>adjacent.has(t.key))
  const local=possible.filter(t=>t.unit===s.unit)
  const auto=s.unit!=='Общие справочники'&&local.length>0
  return {auto,targets:(auto?local:possible).sort((a,b)=>a.unit.localeCompare(b.unit,'ru')||a.label.localeCompare(b.label,'ru'))}
}
async function count(tx:DB,s:Adapter,id:string,targets:Set<string>){
  const old=s.key==='organizations'&&id.startsWith('-')
  const model=old?'Manufacturer':root(s),m=meta(model)
  const pk=m?.fields.find(f=>f.isId)
  if(!m||!pk)return fail('Для составного ключа требуется отдельная проверка связей.')
  const fields=m.fields.filter(f=>f.kind==='object'&&targets.has(f.type))
  const select:Record<string,unknown>={[pk.name]:true}
  const lists:Record<string,boolean>={}
  for(const f of fields){
    if(f.isList)lists[f.name]=true
    else{
      const other=meta(f.type)
      const key=other?.fields.find(v=>v.isId)?.name||other?.primaryKey?.fields[0]
      if(!key)return fail('Не удалось определить ключ связанной сущности.')
      select[f.name]={select:{[key]:true}}
    }
  }
  if(Object.keys(lists).length)select._count={select:lists}
  const key=old?id.slice(1):id
  const value=pk.type==='Int'?Number(key):pk.type==='BigInt'?BigInt(key):key
  const delegate=model[0]!.toLowerCase()+model.slice(1)
  const table=(tx as unknown as Record<string,{findUnique:(args:unknown)=>Promise<Record<string,unknown>|null>}>)[delegate]!
  const record=await table.findUnique({where:{[pk.name]:value},select})
  if(!record)return fail('Карточка недоступна. Обновите список.')
  const totals=new Map<string,number>()
  for(const f of fields){
    const n=f.isList?(record._count as Record<string,number>)[f.name]!:Number(record[f.name]!=null)
    totals.set(f.type,(totals.get(f.type)||0)+n)
  }
  return totals
}
export async function connections(db:PrismaClient,input:unknown):Promise<LinkCount[]>{
  if(!input||typeof input!=='object')return fail('Нужны параметры проверки.',400)
  const {scope,a,b,first,second,targets}=input as Record<string,unknown>
  const src=resolve(scope),plan=linkScope(src)
  if(typeof a!=='string'||typeof b!=='string'||!a||!b||a===b||a.length>180||b.length>180||
    !Array.isArray(targets)||targets.length>plan.targets.length||targets.some(k=>!plan.targets.some(t=>t.key===k)))
    return fail('Проверьте область поиска связей.',400)
  const selected=plan.targets.filter(t=>plan.auto||targets.includes(t.key))
  if(!selected.length)return fail('Выберите справочники для проверки связей.',400)
  return db.$transaction(async tx=>{
    const cards=await src.read(tx,[a,b])
    if(cards.length!==2||!cards.some(c=>c.id===a)||!cards.some(c=>c.id===b)||cards.some(c=>fingerprint(c)!==(c.id===a?first:second)))
      return fail('Данные изменились. Обновите поиск.')
    const keys=new Set(selected.map(t=>t.key))
    const left=await count(tx,src,a,keys),right=await count(tx,src,b,keys)
    return selected.map(t=>({...t,left:left.get(t.key)||0,right:right.get(t.key)||0}))
  },{isolationLevel:'RepeatableRead',timeout:15000})
}
