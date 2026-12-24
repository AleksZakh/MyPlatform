import {createHmac,timingSafeEqual} from 'node:crypto'
import {Prisma,type PrismaClient} from '@prisma/client'
import {directories,phrase,type Preview,type Selection} from '~~/shared/lab-duplicates'
import {fail,validSelection,type DB} from './catalog'
import {graph,type Graph} from './graph'
import {assess} from './review'
import {move,lockWriteSet} from './merge'
import {verify} from './verify'

export type Actor={id:number;login:string;email:string;authType:string}
const lifetime=10*60*1000
function sign(g:Graph,actor:Actor,secret:string,expires:number){
  if(!secret||secret.length<32)fail('Не настроен ключ сессии Space.',503)
  return createHmac('sha256',secret).update('lab-directory-merge/v1\n').update(JSON.stringify([actor.id,actor.login,expires,g])).digest('hex')
}
export async function preview(db:PrismaClient,actor:Actor,secret:string,input:unknown):Promise<Preview>{
  const s=validSelection(input)
  const g=await db.$transaction(tx=>graph(tx,s),{isolationLevel:'RepeatableRead',timeout:20000})
  const {sections,conflicts,changedDocs,warnings,blocks}=assess(g)
  const expires=Date.now()+lifetime
  return {sections,entries:g.entries,conflicts,changes:changedDocs.length,blocks,warnings,expires,
    token:blocks.length?'':sign(g,actor,secret,expires)}
}
type Request={selection:Selection;expires:number;token:string;confirmation:string;accepted:boolean}
const json=(v:unknown)=>JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue
export async function perform(db:PrismaClient,actor:Actor,secret:string,body:Request,authorize:(tx:DB)=>Promise<Actor>){
  const s=validSelection(body?.selection)
  const {expires,token,accepted,confirmation}=body
  if(accepted!==true||confirmation!==phrase(s.target)||typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)||
      !Number.isSafeInteger(expires)||expires<=Date.now()||expires>Date.now()+lifetime)
    fail('Повторите проверку и подтвердите выбор итоговой карточки.',400)
  return db.$transaction(async tx=>{
    await lockWriteSet(tx,s.kind)
    // Re-read the authenticated account under lock. A stale page grants no authority.
    await tx.$queryRaw`SELECT id FROM app_users WHERE id=${actor.id} FOR SHARE NOWAIT`
    const live=await authorize(tx)
    if(live.id!==actor.id||live.login!==actor.login)fail('Учётная запись изменилась.',403)
    const g=await graph(tx,s)
    const a=assess(g)
    if(a.blocks.length||Date.now()>=expires||!timingSafeEqual(Buffer.from(sign(g,live,secret,expires),'hex'),Buffer.from(token,'hex')))
      fail('После проверки изменились данные или истекло время подтверждения. Выполните проверку заново.')
    const id=await move(tx,g,a,live)
    const result=await graph(tx,{kind:s.kind,ids:[id],target:id,anchor:id})
    verify(g,result,a,id)
    const entry=await tx.auditLog.create({data:{
      entityType:({objects:'TestObject',locations:'TestLocation',plps:'Plp',materials:'Material',inspectors:'Inspector',
        contracts:'LabReviewContract',layers:'LabReviewConstructionLayer',types:'LabReviewDocumentType',organizations:'LabReviewCounterparty'})[s.kind],
      entityId:id,action:'UPDATE',category:'DATA',result:'SUCCESS',resourceKey:'lab.handbook.merge',
      actorUserId:live.id,actorEmail:live.email,actorLogin:live.login,actorAuthType:live.authType,
      method:'POST',route:'/api/lab/duplicates/merge',
      note:'Объединение · '+directories[s.kind]+' · '+s.ids.join(', ')+' → '+id,
      beforeData:json({selection:s,entries:g.entries,places:g.locationList.map(l=>[l.id,l.testObjectId,l.name,l.note]),
        links:g.links.map(l=>[l.objectId,l.contractId]),preferences:g.properties.map(p=>[p.objectId,p.organizationId,p.role,p.hidden]),
        participants:g.participants.map(l=>[l.objectId,l.counterpartyId]),origins:g.owners,
        samples:g.samples.map(r=>[r.id,r.testLocation.id,r.plp.id,r.inspector.id,r.receiptMaterial.id]),
        receipts:g.receipts.map(r=>[r.id,r.material.id]),contracts:g.agreements,types:g.types,
        documents:g.docs.map(d=>[d.id,d.object.id,d.additionalObjects.map(l=>l.object.id),d.contractObject?.contract.id,
          d.supplier?.id,d.contractor.id,d.constructionLayer?.id,d.documentType.id,d.materials.map(m=>[m.id,m.material?.id,m.manufacturer?.id])])}),
      afterData:json({card:result.keep,documents:a.changedDocs,templates:g.templatePlan.map(t=>[t.table,t.id]),verified:true})
    },select:{id:true}})
    return {id,name:result.keep.name,auditId:entry.id,documents:a.changedDocs.length,samples:g.samples.length}
  },{isolationLevel:'Serializable',timeout:20000,maxWait:3500})
}
