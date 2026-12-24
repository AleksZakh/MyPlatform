import {additionalFields,customReaders} from './extensions'
import {Prisma} from '@prisma/client'
import {directories,type Directory} from '~~/shared/lab-duplicates'
import type {Card,Profile,Source} from '~~/shared/data-admin/types'
import {directory,fail,type DB} from '../lab/duplicates/catalog'

// Only server definitions can name models and columns. Never generate SELECTs from client input.
// To connect a new department, register a projection here. A custom reader may supply
// stable composite keys, filtered rows, aliases and virtual names for nonstandard sources.
type Reader=(tx:DB,ids?:string[])=>Promise<Card[]>
export type Adapter=Source & {read:Reader}
export type Definition=[unit:string,model:string,label:string,fields:string,kind?:Profile,pins?:string]
const lab='УЛК',od='ОДИС',up='УПТС',oi='ОИНТО',general='Общие справочники'
export const definitions:Definition[]=[
 [lab,'Manufacturer','Производители РВК','name','organizations'],
 [lab,'LabReviewCounterparty','Контрагенты РРД','name','organizations'],
 [lab,'RrdHistoricalReviewer','Исполнители РРД','name','inspectors'],
 [lab,'LabReviewedDocument','Реестр РРД','incomingNumber mixtureDescription compositionNumber guaranteeLetterNumber','general','objectId documentTypeId'],
 [lab,'SamplingTest','Акты отбора проб','samplingActNumber','general','testLocationId'],
 [lab,'ReceiptMaterial','Поступления','qualityDocumentNumber','general','materialId'],
 [lab,'TestProtocol','Протоколы испытаний','protocolNumber'],
 [od,'DiagnosticCounterparty','Контрагенты','name','organizations'],
 [od,'DiagnosticContract','Договоры','number','contracts','date'],
 [od,'DiagnosticProjectType','Виды проектов','name'],
 [od,'DiagnosticStructure','Сооружения','structureName roadName obstacleName code','objects','roadName location'],
 [od,'DiagnosticWorkGroup','Группы работ','name'],
 [od,'DiagnosticWorkCategory','Категории работ','name'],
 [od,'DiagnosticWork','Библиотека работ','name code','general','groupId categoryId'],
 [od,'DiagnosticContractWork','Работы по договорам','name code','general','contractId'],
 [od,'DiagnosticStructureWork','Работы по сооружениям','workNameSnapshot workCodeSnapshot'],
 [od,'DiagnosticTripExecutor','Исполнители','name','inspectors'],
 [od,'DiagnosticTrip','Командировки','number destination','general','contractId'],
 [up,'UptsObject','Объекты','name address cadastralNumber','objects','cadastralNumber'],
 [up,'UptsContract','Договоры','number name counterparty','contracts','contractType'],
 [up,'UptsParty','Правообладатели','displayName','organizations'],
 [up,'UptsWorkDefinition','Виды работ','name','general','contractType'],
 [up,'UptsWorkTemplate','Шаблоны работ','name','general','contractType'],
 [up,'UptsReferenceEntry','Справочные значения','name','general','kind parentId'],
 [up,'UptsCourtCase','Судебные дела','number courtName'],
 [up,'UptsSubmission','Обращения','number recipient'],
 [up,'UptsClaim','Претензии','number'],
 [up,'UptsDocument','Документы','title number','general','kind'],
 [up,'UptsHistoricalWork','История работ','title'],
 [up,'UptsObjectObservation','Сведения об объектах','road region district','objects'],
 [oi,'OintoAssetType','Типы имущества','name code'],
 [oi,'OintoAssetStatus','Состояния имущества','name code'],
 [oi,'OintoUnit','Единицы измерения','name symbol code'],
 [oi,'OintoTerritory','Территории','name code'],
 [oi,'OintoMaintenanceType','Виды обслуживания','name code'],
 [oi,'OintoLocation','Места хранения','name code','general','parentId'],
 [oi,'OintoCatalogItem','Номенклатура','name shortName model code','general','typeId unitId'],
 [oi,'OintoAccountingAsset','Бухгалтерский учёт','inventoryNumber'],
 [oi,'OintoAsset','Имущество','equipmentCode serialNumber','general','catalogItemId'],
 [oi,'OintoOrgDepartment','Подразделения','name code'],
 [general,'Department','Подразделения Space','name'],
 [general,'SpaceGroup','Группы Space','name'],
 [general,'DomainGroup','Группы AD','name'],
 [general,'User','Сотрудники','fullName organization','inspectors'],
 ['Библиотека','LibraryCategory','Категории','name'],
 ['Библиотека','LibraryBook','Книги','title publisher'],
 ['Библиотека','LibraryVideo','Видеоматериалы','title'],
]
const captions:Record<string,string>={
  name:'Наименование',fullName:'ФИО',title:'Название',code:'Код',number:'Номер',address:'Адрес',cadastralNumber:'Кадастровый номер',
  displayName:'Наименование',structureName:'Сооружение',roadName:'Дорога',location:'Километраж',obstacleName:'Препятствие',contractType:'Вид договора',
  region:'Регион',district:'Район',road:'Дорога',symbol:'Обозначение',model:'Модель',shortName:'Краткое название',serialNumber:'Серийный номер',
  inventoryNumber:'Инвентарный номер',equipmentCode:'Код имущества',counterparty:'Контрагент',organization:'Организация',
  courtName:'Суд',destination:'Место назначения',recipient:'Получатель',publisher:'Издательство',workCodeSnapshot:'Код работы',workNameSnapshot:'Название работы',
  incomingNumber:'№ Входящего письма',mixtureDescription:'Смесь / карта',compositionNumber:'№ Состава',guaranteeLetterNumber:'№ гарантийного письма',
  samplingActNumber:'№ акта',qualityDocumentNumber:'№ документа',protocolNumber:'№ протокола',parentId:'Родитель',objectId:'Объект',
  testLocationId:'Место отбора',groupId:'Группа',kind:'Вид',categoryId:'Категория',contractId:'Договор',typeId:'Тип',unitId:'Единица',
  catalogItemId:'Номенклатура',documentTypeId:'Код документа',materialId:'Материал',date:'Год договора'
}
function adapters([unit,model,label,names,profile='general',extra='']:Definition):Adapter[]{
  const meta=Prisma.dmmf.datamodel.models.find(m=>m.name===model)
  const id=meta?.fields.find(f=>f.isId)
  const fields=names.split(' '),pins=extra.split(' ').filter(Boolean)
  if(!meta||!id||![...fields,...pins].every(n=>meta.fields.some(f=>f.name===n&&f.kind==='scalar'&&!f.isList)))
    throw new Error('Неверная проекция '+model)
  const delegate=model[0]!.toLowerCase()+model.slice(1)
  const flags=['isActive','active','deletedAt','archivedAt','decommissionedAt'].filter(n=>meta.fields.some(f=>f.name===n))
  const select=Object.fromEntries([id.name,...fields,...pins,...flags].map(n=>[n,true]))
  return fields.map(field=>({
    key:model+'.'+field,unit,label,field:captions[field]||field,
    kind:field==='organization'||field==='counterparty'?'organizations':model==='UptsContract'&&field!=='number'?'general':profile,
    async read(tx,ids){
      const table=(tx as unknown as Record<string,{findMany:(q:unknown)=>Promise<Record<string,unknown>[]>}>)[delegate]!
      const values=ids?.map(s=>{
        if(id.type==='Int'&&(!/^[1-9]\d{0,9}$/.test(s)||Number(s)>2147483647))fail('Некорректный номер записи.',400)
        if(id.type==='BigInt'&&!/^\d{1,19}$/.test(s))fail('Некорректный номер записи.',400)
        return id.type==='Int'?Number(s):id.type==='BigInt'?BigInt(s):s
      })
      const rows=await table.findMany({select,orderBy:{[id.name]:'asc'},where:values?{[id.name]:{in:values}}:{}})
      return rows.map(r=>({
        id:String(r[id.name]),name:String(r[field]??''),aliases:[],
        active:r.isActive!==false&&r.active!==false&&!r.deletedAt&&!r.archivedAt&&!r.decommissionedAt,
        detail:fields.filter(n=>n!==field&&r[n]).map(n=>(captions[n]||n)+' · '+r[n]).join(' / '),
        pins:Object.fromEntries(pins.filter(n=>r[n]!=null&&String(r[n]).trim()).map(n=>[captions[n]||n,r[n] instanceof Date?String(r[n].getUTCFullYear()):String(r[n])]))
      }))
    }
  }))
}
function handbook(kind:Directory):Adapter{
  return {key:kind,kind,merge:kind,unit:lab,label:directories[kind],field:kind==='contracts'?'Номер':'Наименование',
    async read(tx,ids){
      if(ids?.some(v=>!/^(-?[1-9]\d{0,9})$/.test(v)||Math.abs(Number(v))>2147483647))fail('Некорректный номер записи.',400)
      const rows=await directory(tx,kind,ids?.map(Number))
      return rows.map(e=>{
        const pins:Record<string,string>={}
        if(kind==='locations'&&e.detail)pins['Объект']=e.detail.split(' · ')[0]!
        if(kind==='types'&&e.detail)pins['Код документа']=e.detail
        return {id:String(e.id),name:e.name,active:e.active,detail:e.detail||'',pins,
          aliases:[...new Set([...(kind==='objects'&&e.detail?[e.detail]:[]),...(e.aliases||[])])]}
      })
    }}
}
let all:Map<string,Adapter>|undefined
export function registry(){
  if(!all){
    const sources=[...(Object.keys(directories) as Directory[]).map(handbook),...[...definitions,...additionalFields].flatMap(adapters),...customReaders]
    if(new Set(sources.map(s=>s.key)).size!==sources.length||sources.some(s=>!s.key||s.key.length>180||s.key==='*'))
      throw new Error('Ключи источников должны быть уникальными.')
    all=new Map(sources.map(s=>[s.key,s]))
  }
  return all
}
export function resolve(key:unknown){
  const value=typeof key==='string'?registry().get(key):null
  if(!value) return fail('Выберите доступный источник данных.',400)
  return value
}
