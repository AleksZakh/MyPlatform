import type {H3Event} from 'h3';
import type {HistoryWork,ObjectHistory} from '../../shared/types/upts-history';
import {prisma} from '../utils/prisma';
import {writeAuditEvent} from '../utils/auditLog';
import {uptsActor} from './upts-access';
import {objectAccess} from './upts-workflow';
import {fail} from './work/service';
/** Independent queries prevent a JSON-heavy joined aggregate for imported histories. */
export async function objectHistory(event:H3Event,contractId:number,workId?:string):Promise<ObjectHistory>{
 const actor=await uptsActor(event),{c}=await objectAccess(prisma,contractId,actor);
 const rows=await prisma.uptsHistoricalWork.findMany({where:{contractId,...(workId?{id:workId}:{})},orderBy:[{reportedCompletionDate:'asc'},{operationKey:'asc'},{id:'asc'}]});
 if(workId&&!rows.length)fail(404,'Историческая работа не найдена.');
 const links=rows.length?await prisma.uptsHistoricalWorkResource.findMany({where:{workId:{in:rows.map(r=>r.id)}}}):[];
 const resources=links.length?await prisma.uptsDocumentResource.findMany({where:{id:{in:[...new Set(links.map(l=>l.resourceId))]},contractId},select:{id:true,sourceField:true,storedFileId:true}}):[];
 const ids=[...new Set(resources.flatMap(r=>r.storedFileId?[r.storedFileId]:[]))];
 const files=ids.length?await prisma.workProjectFile.findMany({where:{id:{in:ids},projectId:c.projectId,contractId,deletedAt:null,OR:[{scope:'SHARED'},{scope:'PRIVATE',ownerId:actor.id}]},select:{id:true,name:true,documentType:true,size:true}}):[];
 const byFile=new Map(files.map(f=>[f.id,f])),byResource=new Map(resources.map(r=>[r.id,r]));
 const items=rows.map(r=>({id:r.id,title:r.title,historicalState:r.historicalState,reportedCompletionDate:r.reportedCompletionDate?.toISOString().slice(0,10)||null,assigneeId:r.assigneeId,snapshot:r.snapshot,
  resources:links.filter(l=>l.workId===r.id).flatMap(l=>{const x=byResource.get(l.resourceId);return x?[{id:x.id,sourceField:x.sourceField,file:x.storedFileId?byFile.get(x.storedFileId)||null:null}]:[]})})) as unknown as HistoryWork[];
 await writeAuditEvent({event,actorUserId:actor.id,category:'DATA',result:'SUCCESS',resourceKey:'upts.objects',entityType:'UptsContract',entityId:contractId,action:'VIEW',note:'УПТС: просмотр исторических работ Битрикс',afterData:{count:items.length,workId:workId||null}});
 return {projectId:c.projectId,items};
}
