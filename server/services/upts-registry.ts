import {getQuery,setHeader,type H3Event} from 'h3';
import {Prisma} from '@prisma/client';
import {prisma} from '../utils/prisma';
import {uptsActor} from './upts-access';
import {projectWhere} from './work/policy';
import {projectDTO,projectInclude,fail} from './work/service';
import {objectSummaries} from './upts-object-status';
import {registryDetails} from './upts-registry-details';
import {parseObjectStatus} from '../../shared/utils/upts-object-status';
import {portalToday} from '../../shared/utils/work-board';
import {pageWindow} from '../../shared/utils/upts-pagination';
// Same precedence as objectStatus(), including imported historical works.
export const statusSql=Prisma.sql`CASE
 WHEN NOT EXISTS(SELECT 1 FROM work_tasks t WHERE t."uptsContractId"=c.id AND t."deletedAt" IS NULL AND t.status<>'CANCELLED') AND NOT EXISTS(SELECT 1 FROM upts_historical_works h WHERE h."contractId"=c.id)
 THEN CASE WHEN EXISTS(SELECT 1 FROM work_tasks t WHERE t."uptsContractId"=c.id AND t."deletedAt" IS NULL AND t.status='CANCELLED') THEN 'CANCELLED' ELSE 'EMPTY' END
 WHEN EXISTS(SELECT 1 FROM work_tasks t WHERE t."uptsContractId"=c.id AND t."deletedAt" IS NULL AND t.status NOT IN ('DONE','CANCELLED') AND t."blockedReason"<>'') OR EXISTS(SELECT 1 FROM upts_historical_works h WHERE h."contractId"=c.id AND h."historicalState"='REVIEW_REQUIRED') THEN 'BLOCKED'
 WHEN EXISTS(SELECT 1 FROM work_tasks t WHERE t."uptsContractId"=c.id AND t."deletedAt" IS NULL AND t.status='IN_PROGRESS') THEN 'IN_PROGRESS'
 WHEN EXISTS(SELECT 1 FROM work_tasks t WHERE t."uptsContractId"=c.id AND t."deletedAt" IS NULL AND t.status NOT IN ('TODO','IN_PROGRESS','DONE','CANCELLED')) OR EXISTS(SELECT 1 FROM upts_historical_works h WHERE h."contractId"=c.id AND h."historicalState"<>'COMPLETION_REPORTED') THEN 'REVIEW'
 WHEN NOT EXISTS(SELECT 1 FROM work_tasks t WHERE t."uptsContractId"=c.id AND t."deletedAt" IS NULL AND t.status NOT IN ('DONE','CANCELLED')) THEN 'DONE'
 WHEN EXISTS(SELECT 1 FROM work_tasks t WHERE t."uptsContractId"=c.id AND t."deletedAt" IS NULL AND t.status='DONE') OR EXISTS(SELECT 1 FROM upts_historical_works h WHERE h."contractId"=c.id AND h."historicalState"='COMPLETION_REPORTED') THEN 'IN_PROGRESS'
 ELSE 'TODO' END`;
export function optionalId(v:unknown){if(v===undefined||v===null||v==='')return null;const n=Number(v);if(!Number.isSafeInteger(n)||n<=0||n>2147483647)fail(400,'Неверный идентификатор фильтра.');return n;}
export async function registryPage(event:H3Event){
 const started=performance.now();
 const a=await uptsActor(event),q=getQuery(event),projectId=optionalId(q.projectId),contractId=optionalId(q.contractId),employeeId=optionalId(q.employeeId);
 const text=String(q.q||'').trim().slice(0,200),documentType=String(q.documentType||'').slice(0,100),status=parseObjectStatus(q.objectStatus);
 if(q.objectStatus&&!status)fail(400,'Неизвестный статус объекта.');
 const accessMs=performance.now()-started;
 const finish=(value:any)=>{setHeader(event,'Server-Timing',`upts_access;dur=${accessMs.toFixed(1)}, upts_total;dur=${(performance.now()-started).toFixed(1)}`);return value;};
 const size=[15,24,48,96].includes(Number(q.pageSize))?Number(q.pageSize):15;
 const requested=Math.max(1,Math.min(10000000,Math.floor(Number(q.page)||1)));
 const allowed=await prisma.workProject.findMany({where:{...projectWhere(a),upts:{isNot:null},archivedAt:q.archived==='1'?{not:null}:null,...(projectId?{id:projectId}:{})},select:{id:true}});
 const empty={projects:[],tasks:[],today:portalToday(),registry:{total:0,page:1,pageSize:size}};
 if(!allowed.length)return finish(empty);
 const where=contractConditions(allowed.map(p=>p.id),{contractId,employeeId,text,documentType,status});
 const selected=await prisma.$transaction(async tx=>{
  const [count]=await tx.$queryRaw<{total:number}[]>`SELECT count(*)::int total FROM upts_contracts c JOIN work_projects p ON p.id=c."projectId" WHERE ${where}`;
  const window=pageWindow(count?.total||0,requested,size);
  const rows=await tx.$queryRaw<{id:number}[]>`SELECT c.id FROM upts_contracts c JOIN work_projects p ON p.id=c."projectId" WHERE ${where} ORDER BY c.id DESC LIMIT ${size} OFFSET ${window.start}`;
  return {ids:rows.map(r=>r.id),window};
 },{isolationLevel:'RepeatableRead',timeout:15000});
 if(!selected.ids.length)return finish({...empty,registry:{total:selected.window.total,page:selected.window.page,pageSize:size}});
 const ids=selected.ids;
 // Recheck current project visibility when hydrating. No entire-project relation loads.
 const projects=await prisma.workProject.findMany({where:{...projectWhere(a),upts:{contracts:{some:{id:{in:ids},deletedAt:null}}}},include:{...projectInclude,upts:{include:{contracts:{where:{id:{in:ids},deletedAt:null}}}}}});
 const visibleIds=projects.flatMap(p=>p.upts!.contracts.map(c=>c.id));
 const [summaries,details]=await Promise.all([objectSummaries(prisma,visibleIds),registryDetails(prisma,visibleIds)]);
 const order=new Map(ids.map((id,i)=>[id,i]));
 return finish(JSON.parse(JSON.stringify({
  projects:projects.map(p=>({...projectDTO(p,a),upts:{...p.upts,objects:[],contracts:p.upts!.contracts.sort((a,b)=>order.get(a.id)!-order.get(b.id)!).map(c=>({...c,author:details.authors.get(c.id)||null,upcomingWorks:details.upcoming.get(c.id)||[],objectStatus:summaries.get(c.id)?.status||'EMPTY',workProgress:summaries.get(c.id)?.progress}))}})),
  tasks:[],today:portalToday(),registry:{total:selected.window.total,page:selected.window.page,pageSize:size,ids:visibleIds.sort((a,b)=>order.get(a)!-order.get(b)!)},
 })));
}

/** Lightweight global filter vocabulary, requested only when opening the document filter. */
export async function registryOptions(event:H3Event){
 const a=await uptsActor(event),q=getQuery(event);
 const rows=await prisma.workProjectFile.groupBy({by:['documentType'],where:{scope:'SHARED',deletedAt:null,contract:{deletedAt:null},project:{...projectWhere(a),upts:{isNot:null},archivedAt:q.archived==='1'?{not:null}:null}}});
 return {documentTypes:[...new Set(rows.map(r=>r.documentType||'Иное'))].sort((a,b)=>a.localeCompare(b,'ru'))};
}

export function contractConditions(ids:number[],{contractId,employeeId,text,documentType,status}:{contractId:number|null;employeeId:number|null;text:string;documentType:string;status:string|null|undefined}){
 const conditions:Prisma.Sql[]=[Prisma.sql`c."deletedAt" IS NULL`,Prisma.sql`c."projectId" IN (${Prisma.join(ids)})`];
 if(contractId)conditions.push(Prisma.sql`c.id=${contractId}`);
 if(employeeId)conditions.push(Prisma.sql`EXISTS(SELECT 1 FROM work_tasks t WHERE t."uptsContractId"=c.id AND t."deletedAt" IS NULL AND t."assigneeId"=${employeeId})`);
 if(documentType)conditions.push(Prisma.sql`EXISTS(SELECT 1 FROM work_project_files f WHERE f."contractId"=c.id AND f."deletedAt" IS NULL AND f.scope='SHARED' AND COALESCE(NULLIF(f."documentType",''),'Иное')=${documentType})`);
 if(status)conditions.push(Prisma.sql`(${statusSql})=${status}`);
 if(text){
  const term='%'+text.replace(/[\\%_]/g,'\\$&')+'%';
  conditions.push(Prisma.sql`(c.number ILIKE ${term} OR c.name ILIKE ${term} OR p.name ILIKE ${term}
   OR EXISTS(SELECT 1 FROM jsonb_each_text(c."objectDetails") j WHERE j.key IN ('road','stage','sourceCadastralNumber','basisContractNumber','address','requestNumber','landCategory') AND j.value ILIKE ${term})
   OR EXISTS(SELECT 1 FROM work_tasks t LEFT JOIN app_users u ON u.id=t."assigneeId" WHERE t."uptsContractId"=c.id AND t."deletedAt" IS NULL ${employeeId?Prisma.sql`AND t."assigneeId"=${employeeId}`:Prisma.empty} AND (t.title ILIKE ${term} OR t.description ILIKE ${term} OR u."fullName" ILIKE ${term} OR u.login ILIKE ${term})))`);
 }
 return Prisma.join(conditions,' AND ');
}

/** Export scope needs object identifiers, not every task and its relations. */
export async function exportObjects(event:H3Event){
 const a=await uptsActor(event),q=getQuery(event),projectId=optionalId(q.projectId),contractId=optionalId(q.contractId),employeeId=optionalId(q.employeeId);
 const status=parseObjectStatus(q.objectStatus);if(q.objectStatus&&!status)fail(400,'Неизвестный статус объекта.');
 const projects=await prisma.workProject.findMany({where:{...projectWhere(a),upts:{isNot:null},archivedAt:q.archived==='1'?{not:null}:null,...(projectId?{id:projectId}:{})},select:{id:true}});
 if(!projects.length)return [];
 const where=contractConditions(projects.map(p=>p.id),{contractId,employeeId,text:String(q.q||'').trim().slice(0,200),documentType:String(q.documentType||'').slice(0,100),status});
 return prisma.$queryRaw<{id:number;number:string;name:string;objectDetails:{sourceCadastralNumber?:string|null}}[]>`SELECT c.id,c.number,c.name,jsonb_build_object('sourceCadastralNumber',c."objectDetails"->'sourceCadastralNumber') AS "objectDetails" FROM upts_contracts c JOIN work_projects p ON p.id=c."projectId" WHERE ${where} ORDER BY c.id`;
}
