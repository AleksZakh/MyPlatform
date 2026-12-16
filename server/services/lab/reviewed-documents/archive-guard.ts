import type { Prisma } from '@prisma/client';
export type SharedDictionary = 'material'|'manufacturer'|'object';
// Run in the SAME serializable transaction as the existing soft-delete operation.
// All configured relations are protected, even if a source was later deactivated.
// Historical documents retain their IDs; only non-archived records prevent soft deletion.
export async function countRrdReferences(db:Prisma.TransactionClient, kind:SharedDictionary,id:number) {
  let links:number[],documents:number;
  if(kind==='material') {
    [links,documents]=await Promise.all([
      Promise.all([db.labReviewDocumentTypeMaterial.count({where:{materialId:id}}),db.labReviewMaterialManufacturer.count({where:{materialId:id}})]),
      db.labReviewedDocumentMaterial.count({where:{materialId:id,document:{is:{archivedAt:null}}}}),
    ]);
  } else if(kind==='manufacturer') {
    [links,documents]=await Promise.all([
      Promise.all([db.labReviewSupplierManufacturer.count({where:{manufacturerId:id}}),db.labReviewMaterialManufacturer.count({where:{manufacturerId:id}}),db.labReviewCounterparty.count({where:{manufacturerId:id}}),db.rrdSecondaryManufacturer.count({where:{manufacturerId:id}})]),
      db.labReviewedDocumentMaterial.count({where:{manufacturer:{OR:[{manufacturerId:id},{secondarySources:{some:{manufacturerId:id}}}]},document:{is:{archivedAt:null}}}}),
    ]);
  } else {
    [links,documents]=await Promise.all([
      Promise.all([db.labReviewContractObject.count({where:{objectId:id}}),db.labReviewObjectCounterparty.count({where:{objectId:id}}),db.rrdObjectPreference.count({where:{objectId:id}})]),
      db.labReviewedDocument.count({where:{OR:[{objectId:id},{additionalObjects:{some:{objectId:id}}}],archivedAt:null}}),
    ]);
  }
  return {links:links.reduce((a,b)=>a+b,0),documents};
}
export function rrdArchiveMessage(refs:{links:number;documents:number}) {
  return `Позиция используется в РРД: справочных связей — ${refs.links}, ссылок в действующих документах — ${refs.documents}. Удаление запрещено.`;
}
