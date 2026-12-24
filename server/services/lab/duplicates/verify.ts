import {fail} from './catalog'
import type {Graph} from './graph'
import type {Assessment} from './review'

/** Compare the actual edges after the write with the projection of every original edge. */
export function verify(before:Graph,after:Graph,plan:Assessment,id:number){
  const kind=before.selection.kind
  const mapped=(k:string,i:number|undefined)=>i&&kind===k&&before.selection.ids.includes(i)?id:i
  const loc=(i:number)=>kind==='objects'?plan.places.get(i)!.keep:mapped('locations',i)
  function snapshot(g:Graph,original:boolean){
    const edges=new Set<string>()
    const add=(...values:unknown[])=>edges.add(JSON.stringify(values))
    for(const d of g.docs){
      const object=mapped('objects',d.object.id)
      add('doc',d.id,object,mapped('contracts',d.contractObject?.contract.id),mapped('organizations',d.contractor.id),
        mapped('organizations',d.supplier?.id),mapped('layers',d.constructionLayer?.id),mapped('types',d.documentType.id),
        d.sequenceNumber,d.archivedAt,d.previousDocumentId,d.concreteSpec,d.version+(original&&plan.changedDocs.includes(d.id)?1:0))
      for(const l of d.additionalObjects){
        const i=mapped('objects',l.object.id)
        if(i!==object||!original)add('extra',d.id,i)
      }
      for(const m of d.materials)add('line',d.id,m.id,m.position,mapped('materials',m.material?.id),mapped('organizations',m.manufacturer?.id))
      for(const x of d.attachments)add('file',d.id,x.id)
      for(const p of d.reviewers)add('user',d.id,p.user.id)
    }
    for(const l of g.locationList)add('place',loc(l.id),mapped('objects',l.testObjectId))
    for(const r of g.samples){
      add('sample',r.id,loc(r.testLocation.id),mapped('plps',r.plp.id),mapped('inspectors',r.inspector.id),r.testProtocol?.id,
        r.samplingDocumentPath,r.testProtocol?.protocolDocumentPath,r.receiptMaterial.id,r.receiptMaterial.qualityDocumentPath,r.deletedAt)
      for(const a of r.attachments)add('attachment',r.id,a.id)
    }
    for(const r of g.receipts)add('receipt',r.id,mapped('materials',r.material.id),r.manufacturer?.id,r.qualityDocumentPath)
    for(const l of g.links)add('link',mapped('objects',l.objectId),mapped('contracts',l.contractId))
    for(const l of g.properties)add('pref',mapped('objects',l.objectId),mapped('organizations',l.organizationId),l.role,l.hidden)
    for(const l of g.participants)add('member',mapped('objects',l.objectId),mapped('organizations',l.counterpartyId))
    for(const m of g.makers)add('maker',m.id,m._count.ointoCatalogItems)
    for(const p of g.production)add('produced',mapped('materials',p.materialId),p.manufacturerId)
    for(const p of g.codes)add('code',mapped('types',p.documentTypeId),mapped('materials',p.materialId))
    for(const p of g.suppliers)add('pair',mapped('organizations',p.supplierId),p.manufacturerId)
    return edges
  }
  const a=snapshot(before,true),b=snapshot(after,false)
  if(a.size!==b.size||[...a].some(k=>!b.has(k)))fail('Контроль связей не пройден. Слияние отменено.')
}
