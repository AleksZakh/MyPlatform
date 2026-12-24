import type {Prisma} from '@prisma/client'
import type {Selection} from '~~/shared/lab-duplicates'
import {directory,fail,type DB} from './catalog'
import {templateChanges} from './templates'

const ref={id:true,name:true} as const
const orderBy={id:'asc'} as const
const contract={id:true,number:true,title:true} as const
const receipt={id:true,receiptDate:true,deletedAt:true,editedAt:true,qualityDocumentNumber:true,qualityDocumentPath:true,
  material:{select:ref},manufacturer:{select:ref}} as const

/** Load everything the merge can affect, including archived reviews and retired locations. */
export async function graph(db:DB,selection:Selection){
  const {kind,ids,target}=selection
  const entries=await directory(db,kind,ids)
  if(entries.length!==ids.length)fail('Состав справочника изменился. Обновите список.')
  const keep=entries.find(x=>x.id===target)!
  const where={id:{in:ids}}
  const picked={in:ids}
  const objects=kind==='objects',plps=kind==='plps',org=kind==='organizations',materials=kind==='materials',contracts=kind==='contracts'
  const parties=org?await db.labReviewCounterparty.findMany({where,orderBy,
    include:{secondarySources:{orderBy:{manufacturerId:'asc'}},aliases:{orderBy:{alias:'asc'}}}}):[]
  const makerMap=new Map<number,number>()
  for(const p of parties){
    if(p.manufacturerId)makerMap.set(p.manufacturerId,p.id)
    for(const m of p.secondarySources){
      if(makerMap.has(m.manufacturerId))fail('Нарушена уникальность связей производителя. Проверьте справочник.')
      makerMap.set(m.manufacturerId,p.id)
    }
  }
  if(org)for(const i of ids)if(i<0)makerMap.set(-i,i)
  const makerIds=[...makerMap.keys()]
  const makers=makerIds.length?await db.manufacturer.findMany({where:{id:{in:makerIds}},orderBy,include:{
    reviewedDocumentCounterparty:{select:{id:true}},secondaryRrdSource:true,
    _count:{select:{ointoCatalogItems:true}}}}):[]
  const catalog=objects?await db.testObject.findMany({where,orderBy}):
    materials?await db.material.findMany({where,orderBy}):
    plps?await db.plp.findMany({where,orderBy}):
    kind==='layers'?await db.labReviewConstructionLayer.findMany({where,orderBy}):[]
  const types=kind==='types'?await db.labReviewDocumentType.findMany({where,orderBy,include:{sequence:true}}):[]
  const inspectors=kind==='inspectors'?await db.inspector.findMany({where,orderBy}):[]
  const agreements=contracts?await db.labReviewContract.findMany({where,orderBy}):[]
  const properties=objects||org?await db.rrdObjectPreference.findMany({
    where:objects?{objectId:picked}:{organizationId:picked},orderBy:[{objectId:'asc'},{organizationId:'asc'},{role:'asc'}],
    include:{organization:{select:ref},object:{select:ref}}}):[]
  const participants=objects||org?await db.labReviewObjectCounterparty.findMany({
    where:objects?{objectId:picked}:{counterpartyId:picked},orderBy:[{objectId:'asc'},{counterpartyId:'asc'}],
    include:{counterparty:{select:{...ref,isContractor:true,isSupplier:true,isManufacturer:true}},object:{select:ref}}}):[]
  const links=objects||contracts?await db.labReviewContractObject.findMany({
    where:objects?{objectId:picked}:{contractId:picked},orderBy:[{objectId:'asc'},{contractId:'asc'}],
    include:{object:{select:ref},contract:{select:contract}}}):[]
  const suppliers=org?await db.labReviewSupplierManufacturer.findMany({
    where:{OR:[{supplierId:picked},{manufacturerId:{in:makerIds}}]},orderBy:[{supplierId:'asc'},{manufacturerId:'asc'}],
    include:{manufacturer:{select:ref},supplier:{select:ref}}}):[]
  const production=materials||org?await db.labReviewMaterialManufacturer.findMany({
    where:materials?{materialId:picked}:{manufacturerId:{in:makerIds}},orderBy:[{materialId:'asc'},{manufacturerId:'asc'}],
    include:{material:{select:ref},manufacturer:{select:ref}}}):[]
  const codes=materials||kind==='types'?await db.labReviewDocumentTypeMaterial.findMany({
    where:materials?{materialId:picked}:{documentTypeId:picked},orderBy:[{materialId:'asc'},{documentTypeId:'asc'}],include:{material:{select:ref},documentType:{select:{...ref,code:true}}}}):[]
  const locationList=objects||kind==='locations'?await db.testLocation.findMany({where:objects?{testObjectId:picked}:where,orderBy,include:{testObject:{select:ref}}}):[]
  const receiptWhere:Prisma.ReceiptMaterialWhereInput=materials?{materialId:picked}:{manufacturerId:{in:makerIds}}
  const receipts=materials||org?await db.receiptMaterial.findMany({where:receiptWhere,orderBy,select:receipt}):[]
  const inRvk=plps||kind==='locations'||kind==='inspectors'
  const samples=objects||inRvk||materials||org?await db.samplingTest.findMany({
    where:objects?{testLocation:{testObjectId:picked}}:plps?{plpId:picked}:kind==='inspectors'?{inspectorId:picked}:kind==='locations'?{testLocationId:picked}:{receiptMaterial:receiptWhere},orderBy,
    select:{id:true,samplingActNumber:true,samplingDate:true,deletedAt:true,editedAt:true,samplingDocumentPath:true,
      inspector:{select:ref},plp:{select:ref},testLocation:{select:{...ref,testObjectId:true,testObject:{select:ref}}},receiptMaterial:{select:receipt},
      attachments:{orderBy,select:{id:true,name:true,updatedAt:true}},
      testProtocol:{select:{id:true,protocolNumber:true,protocolDate:true,editedAt:true,deletedAt:true,protocolDocumentPath:true}}}}):[]
  const forDocs:Prisma.LabReviewedDocumentWhereInput=objects?{OR:[{objectId:picked},{additionalObjects:{some:{objectId:picked}}}]}:
    kind==='types'?{documentTypeId:picked}:contracts?{contractId:picked}:kind==='layers'?{constructionLayerId:picked}:
    materials?{materials:{some:{materialId:picked}}}:
    {OR:[{supplierId:picked},{contractorId:picked},{materials:{some:{manufacturerId:picked}}}]}
  const docs=inRvk?[]:await db.labReviewedDocument.findMany({where:forDocs,orderBy,select:{
    id:true,version:true,updatedAt:true,archivedAt:true,incomingNumber:true,incomingDate:true,sequenceNumber:true,mixtureDescription:true,
    concreteSpec:{select:{kind:true,strength:true,mobility:true,method:true,frost:true,water:true}},
    previousDocumentId:true,subsequentReviews:{orderBy,select:{id:true}},
    object:{select:ref},contractObject:{select:{contract:{select:contract}}},documentType:{select:{id:true,code:true}},
    additionalObjects:{orderBy:{objectId:'asc'},select:{object:{select:ref}}},
    supplier:{select:ref},contractor:{select:ref},constructionLayer:{select:ref},constructionLayerText:true,
    materials:{orderBy:{position:'asc'},select:{id:true,position:true,material:{select:ref},manufacturer:{select:ref}}},
    attachments:{orderBy,select:{id:true,originalName:true,label:true,kind:true}},
    reviewers:{orderBy:{userId:'asc'},select:{user:{select:{id:true,fullName:true,login:true}}}},pendingReviewer:{select:{name:true}}
  }})
  const templatePlan=await templateChanges(db,selection,entries,keep,locationList)
  return {selection,entries,keep,catalog,types,inspectors,parties,makers,agreements,properties,participants,links,suppliers,production,
    codes,locationList,receipts,samples,docs,templatePlan,owners:Object.fromEntries(makerMap)}
}
export type Graph=Awaited<ReturnType<typeof graph>>
