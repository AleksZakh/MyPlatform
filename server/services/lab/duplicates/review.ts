import {normalizedName,type Conflict,type Link} from '~~/shared/lab-duplicates'
import {shortName} from '~~/shared/lab-reviewed-documents/registry'
import {isConcrete,withoutMixture} from '~~/shared/lab-reviewed-documents/create'
import type {Graph} from './graph'

const date=(v:Date|null)=>v?v.toISOString().slice(0,10).split('-').reverse().join('.'):'без даты'
const retired=(v:Date|null)=>v?' · удалена':''
const roles:Record<string,string>={suppliers:'Поставщики',contractors:'Подрядчики',manufacturers:'Производители'}
export function assess(g:Graph){
  const {ids,target,kind,decisions=[]}=g.selection
  const objects=kind==='objects',org=kind==='organizations'
  const chosen=new Set(ids),other=(i:number)=>chosen.has(i)&&target!==i
  const blocks=new Set<string>(),warnings=new Set<string>()
  const counts=new Map<number,number>()
  for(const r of g.samples)counts.set(r.testLocation.id,(counts.get(r.testLocation.id)||0)+1)
  const buckets=new Map<string,Conflict[]>()
  const places=new Map<number,{keep:number;name:string}>()
  for(const l of g.locationList){
    const name=normalizedName(l.name)
    const group=buckets.get(name)||[]
    group.push({id:l.id,source:l.testObjectId,name:l.name,note:l.note||'',active:!l.deletedAt,count:counts.get(l.id)||0})
    buckets.set(name,group)
    places.set(l.id,{keep:l.id,name:l.name})
  }
  const conflicts=objects?[...buckets.values()].filter(list=>new Set(list.map(x=>x.source)).size>1):[]
  const allowed=new Set(conflicts.flat().map(x=>x.id))
  const decision=new Map(decisions.map(x=>[x.id,x]))
  if(decisions.some(d=>!allowed.has(d.id)))blocks.add('Список мест изменился. Сбросьте решения и повторите проверку.')
  for(const list of conflicts){
    for(const l of list){
      const d=decision.get(l.id)
      const end=d&&decision.get(d.keep)
      if(!end||end.id!==end.keep||!list.some(x=>x.id===end.id)){
        blocks.add('Вручную решите, что делать с каждым одноимённым местом отбора.')
        continue
      }
      if(!end.name||!normalizedName(end.name)||end.name.length>1000&&end.name!==list.find(x=>x.id===end.id)?.name)
        blocks.add('Проверьте новые названия мест отбора.')
      if(l.active&&!list.find(x=>x.id===end.id)?.active)blocks.add('Действующие места нельзя объединить с удалённым итоговым местом.')
      places.set(l.id,{keep:end.id,name:end.name})
    }
  }
  const seen=new Map<string,number>()
  if(objects)for(const [i,p] of places){
    if(i!==p.keep)continue
    const k=normalizedName(p.name),old=seen.get(k)
    if(old&&(allowed.has(i)||allowed.has(old))&&decisions.length===allowed.size)blocks.add('Для раздельных мест задайте разные названия.')
    seen.set(k,i)
  }
  if(!g.keep.active)blocks.add('Итоговая запись должна быть действующей.')
  if(g.entries.some(e=>!e.active))warnings.add('Включены удалённые или неактивные карточки. Связанные архивные записи сохранят свой статус.')
  if(kind==='locations'&&new Set(g.locationList.map(l=>l.testObjectId)).size>1)
    blocks.add('Места принадлежат разным объектам. Сначала выберите их в справочнике «Объекты» и решите совпадения вручную.')
  if(kind==='contracts'&&g.agreements.some(c=>other(c.id)&&(c.externalSource||c.externalKey)))
    blocks.add('На исходном договоре есть внешний идентификатор. Сначала согласуйте связь с внешней системой.')
  if(org){
    if(target<0&&g.parties.length)blocks.add('Для связанных организаций сохраните карточку Space. Производители из РВК останутся её источниками.')
    if(g.entries.some(e=>!e.name.trim()||/^[-—–−]+$/.test(e.name.trim())))blocks.add('Служебный прочерк объединять нельзя.')
    if(g.makers.some(m=>m.reviewedDocumentCounterparty&&m.secondaryRrdSource))blocks.add('Производитель привязан одновременно к нескольким карточкам.')
    if(g.makers.length)warnings.add('У производителей РВК сохранятся собственные ID, поступления и связи с оборудованием. Все источники будут закреплены за одной организацией.')
    if(target<0)warnings.add('Для выбранного производителя будет создана общая карточка организации.')
  }
  if(kind==='types'){
    const family=(code:string)=>isConcrete(code)?code:code==='ТР'?code:withoutMixture(code)?'empty':'mixture'
    if(new Set(g.types.map(t=>family(t.code))).size>1)blocks.add('Разные правила учёта у этих кодов. Преобразование документов не допускается.')
    if(new Set(g.docs.map(d=>d.sequenceNumber)).size!==g.docs.length)blocks.add('У документов совпали регистрационные номера. Автоматическая перенумерация запрещена.')
    if(g.docs.length)warnings.add('У документов изменится код. Числовые номера, составы и история повторных рассмотрений сохранятся.')
  }
  const prefs=new Map<string,boolean>()
  for(const p of g.properties){
    const key=(objects?p.organizationId:p.objectId)+'/'+p.role
    if(prefs.has(key)&&prefs.get(key)!==p.hidden)blocks.add('Противоречивые настройки показа участников. Согласуйте их в карточках объектов.')
    prefs.set(key,p.hidden)
  }
  const rows=new Map<string,Link[]>(),unique=new Set<string>()
  function add(group:string,source:number,label:string,description='',key?:string){
    if(!chosen.has(source))return
    if(key){
      const k=[source,group,key].join('|')
      if(unique.has(k))return
      unique.add(k)
    }
    if(!rows.has(group))rows.set(group,[])
    rows.get(group)!.push({source,label,description})
  }
  function addRef(group:string,source:number,r:{id:number;name:string}|null,detail=''){
    if(r)add(group,source,r.name,'№ '+r.id+(detail?' · '+detail:''),String(r.id))
  }
  for(const e of g.entries)add('Карточки',e.id,e.name,[e.detail,e.note,...(e.aliases||[])].filter(Boolean).join(' · '))
  for(const l of g.locationList){
    const p=places.get(l.id)!
    const label=objects?'Места отбора':'Объекты'
    const next=p.keep!==l.id?' → место № '+p.keep:p.name!==l.name?' → '+p.name:''
    add(label,objects?l.testObjectId:l.id,(objects?l.name:l.testObject.name)+next,
      'Место № '+l.id+' · проб '+(counts.get(l.id)||0)+retired(l.deletedAt)+(l.note?' · '+l.note:''))
  }
  const receiptSource=(r:Graph['receipts'][number])=>org?g.owners[r.manufacturer?.id||0]!:r.material.id
  function showReceipt(r:Graph['receipts'][number],source:number){
    add('Поступления',source,'№ '+r.id+' · '+date(r.receiptDate),[r.material.name,r.manufacturer?.name,r.qualityDocumentNumber].filter(Boolean).join(' · ')+retired(r.deletedAt),String(r.id))
    addRef('Материалы',source,r.material)
    addRef('Производители РВК',source,r.manufacturer)
    if(r.qualityDocumentPath)add('Вложения',source,'Документ качества','Поступление № '+r.id,'receipt'+r.id)
  }
  for(const r of g.receipts)showReceipt(r,receiptSource(r))
  for(const r of g.samples){
    const loc=r.testLocation
    const source=objects?loc.testObjectId:kind==='locations'?loc.id:kind==='plps'?r.plp.id:kind==='inspectors'?r.inspector.id:receiptSource(r.receiptMaterial)
    const link='Проба № '+r.id+' · место № '+loc.id
    add('Пробы',source,r.samplingActNumber+' · '+date(r.samplingDate),link+' · '+loc.name+retired(r.deletedAt))
    if(!objects)addRef('Объекты',source,loc.testObject)
    if(!objects&&kind!=='locations')addRef('Места отбора',source,loc)
    addRef('ПЛП',source,r.plp)
    addRef('Инспекторы',source,{id:r.inspector.id,name:shortName(r.inspector.name)})
    showReceipt(r.receiptMaterial,source)
    if(r.samplingDocumentPath)add('Вложения',source,'Акт отбора',link)
    for(const a of r.attachments)add('Вложения',source,a.name,link)
    const p=r.testProtocol
    if(p){
      add('Протоколы',source,(p.protocolNumber||'№ '+p.id)+' · '+date(p.protocolDate),link+retired(p.deletedAt))
      if(p.protocolDocumentPath)add('Вложения',source,'Протокол № '+p.id,link)
    }
  }
  for(const l of g.links){
    if(objects)add('Договоры',l.objectId,l.contract.number,l.contract.title||'',String(l.contractId))
    else addRef('Объекты',l.contractId,l.object)
  }
  for(const r of g.participants){
    const c=r.counterparty
    if(objects){
      if(c.isContractor)addRef('Подрядчики',r.objectId,c)
      if(c.isSupplier)addRef('Поставщики',r.objectId,c)
      if(c.isManufacturer)addRef('Производители',r.objectId,c)
      addRef('Участники',r.objectId,c,'Связь с объектом')
    }else addRef('Объекты',r.counterpartyId,r.object)
  }
  for(const p of g.properties)add('Настройки',objects?p.objectId:p.organizationId,objects?p.organization.name:p.object.name,
    (roles[p.role]||p.role)+' · '+(p.hidden?'скрыто':'закреплено'))
  for(const c of g.codes){
    if(kind==='types')addRef('Материалы',c.documentTypeId,c.material)
    else add('Коды документов',c.materialId,c.documentType.code,c.documentType.name,String(c.documentTypeId))
  }
  for(const p of g.production){
    if(org)addRef('Материалы',g.owners[p.manufacturerId]!,p.material)
    else addRef('Производители РВК',p.materialId,p.manufacturer)
  }
  for(const m of g.makers)add('Источники РВК',g.owners[m.id]!,m.name,'№ '+m.id+' · позиций оборудования '+m._count.ointoCatalogItems)
  for(const p of g.suppliers){
    if(chosen.has(p.supplierId))addRef('Производители РВК',p.supplierId,p.manufacturer)
    if(g.owners[p.manufacturerId])addRef('Поставщики',g.owners[p.manufacturerId]!,p.supplier)
  }
  const changedDocs:number[]=[]
  for(const d of g.docs){
    const a=d.additionalObjects.map(x=>x.object)
    const sources=objects?[d.object.id,...a.map(x=>x.id)]:org?[d.supplier?.id,d.contractor.id,...d.materials.map(m=>m.manufacturer?.id)]:
      kind==='contracts'?[d.contractObject?.contract.id]:kind==='layers'?[d.constructionLayer?.id]:
      kind==='types'?[d.documentType.id]:d.materials.map(m=>m.material?.id)
    const relevant=[...new Set(sources.filter((i):i is number=>i!==undefined&&chosen.has(i)))]
    if(relevant.some(other))changedDocs.push(d.id)
    if(objects&&relevant.length>1)warnings.add('Совпавшие привязки одного документа к объектам будут сведены к одной. Сам документ сохранится.')
    const title=d.sequenceNumber+' '+d.documentType.code+' · запись № '+d.id
    for(const i of relevant){
      add('Документы РРД',i,title,(objects&&i!==d.object.id?'Доп. объект · ':'')+'Вх. '+d.incomingNumber+' · '+date(d.incomingDate)+(d.archivedAt?' · архив':''))
      if(!objects)addRef('Объекты',i,d.object)
      for(const obj of a)if(!objects||!chosen.has(obj.id))addRef('Другие объекты',i,obj)
      if(d.contractObject)add('Договоры',i,d.contractObject.contract.number,d.contractObject.contract.title||'',String(d.contractObject.contract.id))
      addRef('Подрядчики',i,d.contractor)
      addRef('Поставщики',i,d.supplier&&!/^[-—–−]?$/.test(d.supplier.name.trim())?d.supplier:d.contractor)
      addRef('Слои',i,d.constructionLayer)
      if(d.constructionLayerText)add('Слои',i,d.constructionLayerText,'Ручной ввод',d.constructionLayerText)
      add('Коды документов',i,d.documentType.code,'№ '+d.documentType.id,String(d.documentType.id))
      if(d.mixtureDescription||d.concreteSpec)add('Смеси',i,d.mixtureDescription||d.concreteSpec!.kind,title)
      for(const m of d.materials){
        addRef('Материалы',i,m.material)
        addRef('Производители',i,m.manufacturer)
        add('Составы',i,(m.material?.name||'—')+' · '+(m.manufacturer?.name||'—'),title+' · строка '+m.position)
      }
      for(const x of d.attachments)add('Вложения',i,x.originalName||x.label||x.kind,title)
      for(const x of d.reviewers)add('Исполнители',i,shortName(x.user.fullName||x.user.login),title)
      if(d.pendingReviewer)add('Исполнители',i,shortName(d.pendingReviewer.name),title+' · из архива')
      if(d.previousDocumentId)add('Повторные рассмотрения',i,'Ранее № '+d.previousDocumentId,title)
      for(const v of d.subsequentReviews)add('Повторные рассмотрения',i,'Повторно № '+v.id,title)
    }
  }
  for(const t of g.templatePlan)add('Шаблоны',t.source,t.table+' · шаблон № '+t.id,'Обновится точный выбор')
  const sections=[...rows].map(([name,rows])=>({name,rows}))
  return {blocks:[...blocks],warnings:[...warnings],sections,conflicts,places,changedDocs}
}
export type Assessment=ReturnType<typeof assess>
