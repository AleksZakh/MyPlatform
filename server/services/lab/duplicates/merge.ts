import {Prisma} from '@prisma/client'
import type {Directory} from '~~/shared/lab-duplicates'
import {fail,type DB} from './catalog'
import type {Graph} from './graph'
import type {Assessment} from './review'

const DOC='lab_reviewed_documents',LINES='lab_reviewed_document_materials'
const prefs='rrd_object_preferences',parties='lab_review_object_counterparties',pairs='lab_review_contract_objects'
const ref='rrd_filter_templates',rvk='filter_templates',samples='sampling_tests',codes='lab_review_type_materials'
const tables:Record<Directory,string[]>={
  objects:['test_objects','test_locations',samples,parties,pairs,prefs,'rrd_additional_objects',DOC,rvk,ref],
  locations:['test_locations',samples,rvk],plps:['plps',samples,rvk],inspectors:['inspectors',samples,rvk],
  materials:['materials',codes,'lab_review_material_manufacturers','receipt_materials',DOC,LINES,rvk,ref],
  contracts:['lab_review_contracts',pairs,DOC,ref],layers:['lab_review_construction_layers',DOC,ref],
  types:['lab_review_document_types',codes,'lab_review_sequences',DOC,ref],
  organizations:['lab_review_counterparties','rrd_org_aliases','manufacturers','rrd_secondary_manufacturers',
    parties,prefs,'lab_review_supplier_manufacturers',DOC,LINES,ref]
}

// Only the affected write set is locked. Ordinary SELECTs stay available. Never queue behind a writer.
export async function lockWriteSet(db:DB,kind:Directory){
  const names=[...tables[kind]].sort()
  await db.$executeRaw`SET LOCAL lock_timeout = '1200ms'`
  await db.$executeRaw`SET LOCAL statement_timeout = '8s'`
  await db.$executeRaw(Prisma.sql`LOCK TABLE ${Prisma.raw(names.map(t=>'"'+t+'"').join(','))} IN SHARE ROW EXCLUSIVE MODE NOWAIT`)
  // Only delete obsolete dictionary rows and superseded pairs. Reject unknown cascade/set-null paths.
  const removed=[tables[kind][0]!,...(kind==='objects'?['test_locations',pairs,parties,prefs,'rrd_additional_objects']:
    kind==='organizations'?[parties,prefs,'lab_review_supplier_manufacturers']:
    kind==='materials'?[codes,'lab_review_material_manufacturers']:kind==='contracts'?[pairs]:
    kind==='types'?[codes,'lab_review_sequences']:[])]
  const unexpected=await db.$queryRaw<{name:string}[]>(Prisma.sql`
    SELECT c.relname AS name FROM pg_class c JOIN pg_namespace n ON c.relnamespace=n.oid
    WHERE n.nspname=current_schema() AND c.relname IN (${Prisma.join(removed)}) AND (
      EXISTS(SELECT FROM pg_constraint f WHERE f.contype='f' AND f.confrelid=c.oid AND f.confdeltype NOT IN ('a','r'))
      OR EXISTS(SELECT FROM pg_trigger tr WHERE tr.tgrelid=c.oid AND NOT tr.tgisinternal AND tr.tgenabled<>'D' AND tr.tgtype & 8<>0)
    )`)
  if(unexpected.length)fail('Обнаружены дополнительные каскадные правила или триггеры. Нужна проверка схемы БД.')
}

export function expectCount(actual:{count:number},count:number){
  if(actual.count!==count)fail('Количество связей изменилось. Проверьте карточки ещё раз.')
}
function noteOf(rows:{id:number;name:string;note?:string|null;fullName?:string|null}[],id:number){
  const main=rows.find(r=>r.id===id)!
  return [main.note,...rows.filter(r=>r.id!==id&&Boolean(r.note||r.fullName&&r.fullName!==main.fullName))
    .map(r=>['Из № '+r.id+' · '+r.name,r.fullName,r.note].filter(Boolean).join('\n'))].filter(Boolean).join('\n\n')||null
}
async function locations(db:DB,g:Graph,a:Assessment,email:string){
  const standalone=g.selection.kind==='locations'
  const endings=new Map<number,number>()
  for(const l of g.locationList)endings.set(l.id,standalone?g.keep.id:a.places.get(l.id)!.keep)
  const losing=[...endings.keys()].filter(id=>endings.get(id)!==id)
  for(const end of new Set(endings.values())){
    const ids=losing.filter(id=>endings.get(id)===end)
    if(!ids.length)continue
    const n=g.samples.filter(s=>ids.includes(s.testLocation.id)).length
    expectCount(await db.samplingTest.updateMany({where:{testLocationId:{in:ids}},data:{testLocationId:end,editorEmail:email}}),n)
  }
  if(losing.length)expectCount(await db.testLocation.deleteMany({where:{id:{in:losing}}}),losing.length)
  // Assign temporary unique names to permit swaps in a single transaction. No filesystem path is rewritten.
  const changed=g.locationList.filter(l=>endings.get(l.id)===l.id&&a.places.get(l.id)!.name!==l.name)
  for(const l of changed)await db.testLocation.update({where:{id:l.id},data:{name:'__space_merge_'+l.id+'_'+l.testObjectId}})
  const simple:number[]=[]
  for(const l of g.locationList){
    if(endings.get(l.id)!==l.id)continue
    const members=g.locationList.filter(v=>endings.get(v.id)===l.id)
    const name=a.places.get(l.id)!.name
    if(members.length===1&&name===l.name){
      if(!standalone&&l.testObjectId!==g.keep.id)simple.push(l.id)
      continue
    }
    await db.testLocation.update({where:{id:l.id},data:{testObjectId:standalone?l.testObjectId:g.keep.id,name,
      note:noteOf(members,l.id),editorEmail:email}})
  }
  if(simple.length)expectCount(await db.testLocation.updateMany({where:{id:{in:simple}},data:{testObjectId:g.keep.id,editorEmail:email}}),simple.length)
}

async function organization(db:DB,g:Graph,from:number[]){
  const target=g.keep.id
  const party=g.parties.find(r=>r.id===target)
  const main=party?.manufacturerId??(target<0?-target:g.makers.find(m=>!m.deletedAt)?.id??null)
  const roles={isManufacturer:g.makers.length>0||g.parties.some(p=>p.isManufacturer),
    isSupplier:g.parties.some(p=>p.isSupplier),isContractor:g.parties.some(p=>p.isContractor)}
  if(from.length)await db.labReviewCounterparty.updateMany({where:{id:{in:from}},data:{manufacturerId:null}})
  if(main)await db.rrdSecondaryManufacturer.deleteMany({where:{manufacturerId:main}})
  const retained=party?await db.labReviewCounterparty.update({where:{id:target},data:{...roles,isLegacyCopy:false,manufacturerId:main}}):
    await db.labReviewCounterparty.create({data:{...roles,name:g.keep.name,manufacturerId:main}})
  const id=retained.id
  await db.rrdSecondaryManufacturer.updateMany({where:{organizationId:{in:from}},data:{organizationId:id}})
  const secondary=g.makers.filter(m=>m.id!==main&&!m.secondaryRrdSource)
  if(secondary.length)await db.rrdSecondaryManufacturer.createMany({data:secondary.map(m=>({organizationId:id,manufacturerId:m.id}))})
  await db.rrdOrganizationAlias.updateMany({where:{organizationId:{in:from}},data:{organizationId:id}})
  const names=[...new Set(g.entries.filter(e=>e.id!==target&&e.name!==g.keep.name).map(e=>e.name))]
  if(names.length){
    const aliases=await db.rrdOrganizationAlias.findMany({where:{alias:{in:names}}})
    if(aliases.some(x=>x.organizationId!==id)||await db.labReviewCounterparty.count({where:{name:{in:names},id:{notIn:[...from,id]}}}))
      fail('Один из вариантов названия уже принадлежит другой организации.')
    const data=names.filter(n=>!aliases.some(a=>a.alias===n)).map(alias=>({alias,organizationId:id}))
    if(data.length)await db.rrdOrganizationAlias.createMany({data})
  }
  const supplierLinks=g.suppliers.filter(x=>from.includes(x.supplierId))
  if(supplierLinks.length){
    await db.labReviewSupplierManufacturer.createMany({data:supplierLinks.map(l=>({supplierId:id,manufacturerId:l.manufacturerId})),skipDuplicates:true})
    await db.labReviewSupplierManufacturer.deleteMany({where:{supplierId:{in:from}}})
  }
  if(from.length){
    await db.labReviewedDocument.updateMany({where:{supplierId:{in:from}},data:{supplierId:id}})
    await db.labReviewedDocument.updateMany({where:{contractorId:{in:from}},data:{contractorId:id}})
    await db.labReviewedDocumentMaterial.updateMany({where:{manufacturerId:{in:from}},data:{manufacturerId:id}})
  }
  return id
}

export async function move(db:DB,g:Graph,a:Assessment,actor:{id:number;email:string}){
  if(a.blocks.length)fail(a.blocks[0]!)
  const {kind,target,ids}=g.selection
  const from=ids.filter(i=>i!==target&&i>0)
  const source={in:from},where={id:source}
  const obj=kind==='objects',org=kind==='organizations',mat=kind==='materials'
  const id=org?await organization(db,g,from):target
  if(obj||kind==='locations')await locations(db,g,a,actor.email)
  if(obj||org){
    if(g.properties.length){
      await db.rrdObjectPreference.createMany({data:g.properties.map(l=>({objectId:obj?id:l.objectId,
        organizationId:org?id:l.organizationId,role:l.role,hidden:l.hidden})),skipDuplicates:true})
      await db.rrdObjectPreference.deleteMany({where:obj?{objectId:source}:{organizationId:source}})
    }
    if(g.participants.length){
      await db.labReviewObjectCounterparty.createMany({data:g.participants.map(l=>({objectId:obj?id:l.objectId,
        counterpartyId:org?id:l.counterpartyId})),skipDuplicates:true})
      await db.labReviewObjectCounterparty.deleteMany({where:obj?{objectId:source}:{counterpartyId:source}})
    }
  }
  if(obj||kind==='contracts'){
    // Populate both halves of the composite FK before changing the document.
    if(g.links.length)await db.labReviewContractObject.createMany({data:g.links.map(l=>({
      objectId:obj?id:l.objectId,contractId:obj?l.contractId:id,createdAt:l.createdAt})),skipDuplicates:true})
    if(obj){
      const extra=g.docs.filter(d=>!ids.includes(d.object.id)&&d.additionalObjects.some(l=>from.includes(l.object.id)))
      if(extra.length)await db.rrdAdditionalObject.createMany({data:extra.map(d=>({documentId:d.id,objectId:id})),skipDuplicates:true})
      await db.rrdAdditionalObject.deleteMany({where:{OR:[
        {objectId:source},{objectId:id,document:{objectId:{in:ids}}}
      ]}})
      await db.labReviewedDocument.updateMany({where:{objectId:source},data:{objectId:id}})
    }else await db.labReviewedDocument.updateMany({where:{contractId:source},data:{contractId:id}})
    await db.labReviewContractObject.deleteMany({where:obj?{objectId:source}:{contractId:source}})
  }
  if(mat||kind==='types'){
    if(g.codes.length)await db.labReviewDocumentTypeMaterial.createMany({data:g.codes.map(v=>({
      materialId:mat?id:v.materialId,documentTypeId:mat?v.documentTypeId:id})),skipDuplicates:true})
    await db.labReviewDocumentTypeMaterial.deleteMany({where:mat?{materialId:source}:{documentTypeId:source}})
    if(mat){
      if(g.production.length)await db.labReviewMaterialManufacturer.createMany({data:g.production.map(x=>({materialId:id,manufacturerId:x.manufacturerId})),skipDuplicates:true})
      await db.labReviewMaterialManufacturer.deleteMany({where:{materialId:source}})
      await db.labReviewedDocumentMaterial.updateMany({where:{materialId:source},data:{materialId:id}})
      await db.receiptMaterial.updateMany({where:{materialId:source},data:{materialId:id,editorEmail:actor.email}})
    }else{
      const last=g.docs.reduce((m,d)=>Math.max(m,d.sequenceNumber),Math.max(0,...g.types.map(t=>t.sequence?.lastNumber||0)))
      await db.labReviewSequence.upsert({where:{documentTypeId:id},create:{documentTypeId:id,lastNumber:last},update:{lastNumber:last}})
      await db.labReviewedDocument.updateMany({where:{documentTypeId:source},data:{documentTypeId:id}})
      await db.labReviewSequence.deleteMany({where:{documentTypeId:source}})
    }
  }
  if(kind==='layers')await db.labReviewedDocument.updateMany({where:{constructionLayerId:source},data:{constructionLayerId:id}})
  if(kind==='plps')await db.samplingTest.updateMany({where:{plpId:source},data:{plpId:id,editorEmail:actor.email}})
  if(kind==='inspectors')await db.samplingTest.updateMany({where:{inspectorId:source},data:{inspectorId:id,editorEmail:actor.email}})
  if(a.changedDocs.length)expectCount(await db.labReviewedDocument.updateMany({where:{id:{in:a.changedDocs}},
    data:{version:{increment:1},updatedById:actor.id}}),a.changedDocs.length)
  for(const t of g.templatePlan){
    const data=t.data as Prisma.InputJsonObject
    if(t.table==='РРД')await db.rrdFilterTemplate.update({where:{id:t.id},data:{data}})
    else await db.filterTemplate.update({where:{id:t.id},data:{filters:data,editorEmail:actor.email}})
  }
  // Restrictive foreign keys still point to the original records if a link was missed. Such a delete fails the whole transaction.
  switch(kind){
    case 'objects':{
      const all=await db.testObject.findMany({where:{id:{in:ids}},orderBy:{id:'asc'}})
      await db.testObject.update({where:{id},data:{note:noteOf(all,id),editorEmail:actor.email}})
      expectCount(await db.testObject.deleteMany({where}),from.length)
      break
    }
    case 'locations':break
    case 'plps':
      await db.plp.update({where:{id},data:{note:noteOf(g.catalog,id),editorEmail:actor.email}})
      expectCount(await db.plp.deleteMany({where}),from.length)
      break
    case 'inspectors':
      await db.inspector.update({where:{id},data:{note:noteOf(g.inspectors,id),editorEmail:actor.email}})
      expectCount(await db.inspector.deleteMany({where}),from.length)
      break
    case 'materials':
      await db.material.update({where:{id},data:{note:noteOf(g.catalog,id),editorEmail:actor.email}})
      expectCount(await db.material.deleteMany({where}),from.length)
      break
    case 'organizations':if(from.length)expectCount(await db.labReviewCounterparty.deleteMany({where}),from.length);break
    case 'layers':expectCount(await db.labReviewConstructionLayer.deleteMany({where}),from.length);break
    case 'types':expectCount(await db.labReviewDocumentType.deleteMany({where}),from.length);break
    case 'contracts':expectCount(await db.labReviewContract.deleteMany({where}),from.length);break
  }
  return id
}
