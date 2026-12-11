import type { Prisma } from '@prisma/client';
import type { RelationKind, RelationOption } from '~~/shared/lab-reviewed-documents/relations';
import { invalid } from './dictionaries';
type Page = {skip:number;take:number};
type Side = 'left'|'right';
export async function relationOptions(db:Prisma.TransactionClient, kind:RelationKind, side:Side, search:string, paging:Page) {
  const contains={contains:search,mode:'insensitive' as const};
  const named={...paging,orderBy:[{name:'asc' as const},{id:'asc' as const}],select:{id:true,name:true}};
  let rows:RelationOption[],total:number;
  if(kind==='typeMaterial'&&side==='left') {
    const where={OR:[{name:contains},{code:contains}]};
    const [types,count]=await Promise.all([db.labReviewDocumentType.findMany({...named,where,select:{id:true,name:true,code:true,isActive:true}}),db.labReviewDocumentType.count({where})]);
    rows=types.map(x=>({id:x.id,name:`${x.code} — ${x.name}`,active:x.isActive}));total=count;
  } else if(kind==='supplierManufacturer'&&side==='left'||kind==='objectCounterparty'&&side==='right') {
    const where={name:contains,...(side==='right'?{isActive:true,OR:[{isSupplier:true},{isContractor:true}]}:{isSupplier:true})};
    const [items,count]=await Promise.all([db.labReviewCounterparty.findMany({...named,where,select:{id:true,name:true,isActive:true,isSupplier:true}}),db.labReviewCounterparty.count({where})]);
    rows=items.map(x=>({id:x.id,name:x.name,active:x.isActive&&(side==='right'||x.isSupplier)}));total=count;
  } else if(kind==='objectCounterparty'&&side==='left') {
    const where={name:contains};
    const [items,count]=await Promise.all([db.testObject.findMany({...named,where,select:{id:true,name:true,deletedAt:true}}),db.testObject.count({where})]);
    rows=items.map(x=>({id:x.id,name:x.name,active:x.deletedAt===null}));total=count;
  } else if(kind==='materialManufacturer'&&side==='left'||kind==='typeMaterial'&&side==='right') {
    const where={name:contains,...(side==='right'?{deletedAt:null}:{})};
    const [items,count]=await Promise.all([db.material.findMany({...named,where,select:{id:true,name:true,deletedAt:true}}),db.material.count({where})]);
    rows=items.map(x=>({id:x.id,name:x.name,active:x.deletedAt===null}));total=count;
  } else {
    const where={name:contains,deletedAt:null};
    const [items,count]=await Promise.all([db.manufacturer.findMany({...named,where,select:{id:true,name:true,deletedAt:true}}),db.manufacturer.count({where})]);
    rows=items.map(x=>({id:x.id,name:x.name,active:x.deletedAt===null}));total=count;
  }
  return {rows,total};
}
export async function linkedOptions(db:Prisma.TransactionClient, kind:RelationKind, leftId:number,paging:Page):Promise<{rows:RelationOption[];total:number}> {
  // Archived entries remain visible in configured relationships and can be detached.
  const common={id:true,name:true,deletedAt:true} as const;
  const map=(v:{id:number;name:string;deletedAt:Date|null})=>({id:v.id,name:v.name,active:v.deletedAt===null});
  if(kind==='typeMaterial') {
    const where={documentTypeId:leftId};
    const [rows,total]=await Promise.all([db.labReviewDocumentTypeMaterial.findMany({...paging,where,orderBy:{materialId:'asc'},select:{material:{select:common}}}),db.labReviewDocumentTypeMaterial.count({where})]);
    return {rows:rows.map(x=>map(x.material)),total};
  }
  if(kind==='supplierManufacturer') {
    const where={supplierId:leftId};
    const [rows,total]=await Promise.all([db.labReviewSupplierManufacturer.findMany({...paging,where,orderBy:{manufacturerId:'asc'},select:{manufacturer:{select:common}}}),db.labReviewSupplierManufacturer.count({where})]);
    return {rows:rows.map(x=>map(x.manufacturer)),total};
  }
  if(kind==='materialManufacturer') {
    const where={materialId:leftId};
    const [rows,total]=await Promise.all([db.labReviewMaterialManufacturer.findMany({...paging,where,orderBy:{manufacturerId:'asc'},select:{manufacturer:{select:common}}}),db.labReviewMaterialManufacturer.count({where})]);
    return {rows:rows.map(x=>map(x.manufacturer)),total};
  }
  const where={objectId:leftId};
  const [rows,total]=await Promise.all([db.labReviewObjectCounterparty.findMany({...paging,where,orderBy:{counterpartyId:'asc'},select:{counterparty:{select:{id:true,name:true,isActive:true,isSupplier:true,isContractor:true}}}}),db.labReviewObjectCounterparty.count({where})]);
  return {rows:rows.map(({counterparty:x})=>({id:x.id,name:x.name,active:x.isActive&&(x.isSupplier||x.isContractor)})),total};
}
export async function changeRelation(db:Prisma.TransactionClient,kind:RelationKind,leftId:number,rightId:number,link:boolean) {
  // These are lookup hints, not document identities. Detaching a hint does not change documents.
  const unavailable=()=>invalid('Одна из позиций недоступна или не имеет нужной роли.',409);
  if(kind==='typeMaterial') {
    const data={documentTypeId:leftId,materialId:rightId},where={documentTypeId_materialId:data};
    const before=!!await db.labReviewDocumentTypeMaterial.findUnique({where});
    if(link) {
      if(!await db.labReviewDocumentType.findFirst({where:{id:leftId,isActive:true}})||!await db.material.findFirst({where:{id:rightId,deletedAt:null}}))unavailable();
      if(!before)await db.labReviewDocumentTypeMaterial.create({data});
    } else if(before)await db.labReviewDocumentTypeMaterial.delete({where});
    return {entity:'LabReviewDocumentTypeMaterial',data,before};
  }
  if(kind==='supplierManufacturer') {
    const data={supplierId:leftId,manufacturerId:rightId},where={supplierId_manufacturerId:data};
    const before=!!await db.labReviewSupplierManufacturer.findUnique({where});
    if(link) {
      if(!await db.labReviewCounterparty.findFirst({where:{id:leftId,isActive:true,isSupplier:true}})||!await db.manufacturer.findFirst({where:{id:rightId,deletedAt:null}}))unavailable();
      if(!before)await db.labReviewSupplierManufacturer.create({data});
    } else if(before)await db.labReviewSupplierManufacturer.delete({where});
    return {entity:'LabReviewSupplierManufacturer',data,before};
  }
  if(kind==='materialManufacturer') {
    const data={materialId:leftId,manufacturerId:rightId},where={materialId_manufacturerId:data};
    const before=!!await db.labReviewMaterialManufacturer.findUnique({where});
    if(link) {
      if(!await db.material.findFirst({where:{id:leftId,deletedAt:null}})||!await db.manufacturer.findFirst({where:{id:rightId,deletedAt:null}}))unavailable();
      if(!before)await db.labReviewMaterialManufacturer.create({data});
    } else if(before)await db.labReviewMaterialManufacturer.delete({where});
    return {entity:'LabReviewMaterialManufacturer',data,before};
  }
  const data={objectId:leftId,counterpartyId:rightId},where={objectId_counterpartyId:data};
  const before=!!await db.labReviewObjectCounterparty.findUnique({where});
  if(link) {
    if(!await db.testObject.findFirst({where:{id:leftId,deletedAt:null}})||!await db.labReviewCounterparty.findFirst({where:{id:rightId,isActive:true,OR:[{isSupplier:true},{isContractor:true}]}}))unavailable();
    if(!before)await db.labReviewObjectCounterparty.create({data});
  } else if(before)await db.labReviewObjectCounterparty.delete({where});
  return {entity:'LabReviewObjectCounterparty',data,before};
}
