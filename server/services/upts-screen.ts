import {assetPage} from './upts-assets';
import {getQuery,setHeader,type H3Event} from 'h3';
import {Prisma} from '@prisma/client';
import {prisma} from '../utils/prisma';
import {uptsActor} from './upts-access';
import {projectWhere,taskRights} from './work/policy';
import {projectDTO,projectInclude,contractSelect,userSelect,fail} from './work/service';
import {statusSql,optionalId,contractConditions} from './upts-registry';
import {objectSummaries} from './upts-object-status';
import {registryDetails} from './upts-registry-details';
import {portalToday} from '../../shared/utils/work-board';
import {parseObjectStatus} from '../../shared/utils/upts-object-status';
import {pageWindow} from '../../shared/utils/upts-pagination';
import {taskSummary} from '../../shared/utils/upts';

/** Interactive screens never materialize the whole object/task graph. */
export async function screenSnapshot(event:H3Event){
 const started=performance.now(),a=await uptsActor(event),accessMs=performance.now()-started,q=getQuery(event);
 const section=String(q.section||'overview');
 if(!['overview','tasks','employees','projects','objects','files','team'].includes(section))fail(400,'Неизвестный раздел УПТС.');
 const projectId=optionalId(q.projectId),contractId=optionalId(q.contractId),employeeId=optionalId(q.employeeId);
 const text=String(q.q||'').trim().slice(0,200),documentType=String(q.documentType||'').slice(0,100),status=parseObjectStatus(q.objectStatus);
 if(q.objectStatus&&!status)fail(400,'Неизвестный статус объекта.');
 const size=[15,24,48,96].includes(Number(q.pageSize))?Number(q.pageSize):15;
 const requested=Number.isFinite(Number(q.page))?Math.max(1,Math.min(10000000,Math.floor(Number(q.page)||1))):1;
 const today=portalToday();let scopeMs=0,aggregateMs=0;
 const projects=await prisma.workProject.findMany({where:{...projectWhere(a),upts:section==='objects'?{isDemo:false,...(contractId?{contracts:{some:{id:contractId,deletedAt:null}}}:{})}:contractId?{contracts:{some:{id:contractId,deletedAt:null}}}:{isNot:null},archivedAt:q.archived==='1'?{not:null}:null,...(projectId?{id:projectId}:{})},include:{...projectInclude,upts:true},take:501,orderBy:{id:'asc'}});
 if(projects.length>500)fail(422,'Более 500 проектов. Выберите проект.');
 scopeMs=performance.now()-started-accessMs;
 const emptySummary=taskSummary([],today);
 const finish=(value:unknown)=>{setHeader(event,'Cache-Control','private, no-store');setHeader(event,'Server-Timing',`upts_access;dur=${accessMs.toFixed(1)}, upts_scope;dur=${scopeMs.toFixed(1)}, upts_aggregate;dur=${aggregateMs.toFixed(1)}, upts_total;dur=${(performance.now()-started).toFixed(1)}`);return JSON.parse(JSON.stringify(value));};
 if(!projects.length)return finish({projects:[],tasks:[],today,screen:{section,summary:emptySummary,objectTotal:0,employees:[],attentionIds:[],nearestIds:[],projectStats:{},page:{total:0,page:1,pageSize:size}}});
 const ids=projects.map(p=>p.id),byId=new Map(projects.map(p=>[p.id,p]));
 const contractsWhere=contractConditions(ids,{contractId,employeeId,text,documentType,status});
 const conditions:Prisma.Sql[]=[Prisma.sql`t."projectId" IN (${Prisma.join(ids)})`,Prisma.sql`t."deletedAt" IS NULL`,Prisma.sql`(t."uptsContractId" IS NULL OR c."deletedAt" IS NULL)`];
 if(contractId)conditions.push(Prisma.sql`t."uptsContractId"=${contractId}`);
 if(employeeId)conditions.push(Prisma.sql`t."assigneeId"=${employeeId}`);
 if(documentType)conditions.push(Prisma.sql`EXISTS(SELECT 1 FROM work_project_files f WHERE f."contractId"=c.id AND f."deletedAt" IS NULL AND f.scope='SHARED' AND COALESCE(NULLIF(f."documentType",''),'Иное')=${documentType})`);
 if(status)conditions.push(Prisma.sql`c.id IS NOT NULL AND (${statusSql})=${status}`);
 if(text){const term='%'+text.replace(/[\\%_]/g,'\\$&')+'%';conditions.push(Prisma.sql`(t.title ILIKE ${term} OR t.description ILIKE ${term} OR p.name ILIKE ${term} OR u."fullName" ILIKE ${term} OR u.login ILIKE ${term} OR c.number ILIKE ${term} OR c.name ILIKE ${term} OR EXISTS(SELECT 1 FROM jsonb_each_text(c."objectDetails") j WHERE j.key IN ('road','stage','sourceCadastralNumber','basisContractNumber','address','requestNumber','landCategory') AND j.value ILIKE ${term}))`);}
 const from=Prisma.sql`FROM work_tasks t JOIN work_projects p ON p.id=t."projectId" LEFT JOIN upts_contracts c ON c.id=t."uptsContractId" LEFT JOIN app_users u ON u.id=t."assigneeId" WHERE ${Prisma.join(conditions,' AND ')}`;
 type Counts={projectId:number;assigneeId:number|null;total:number;done:number;active:number;overdue:number;blocked:number;unassigned:number;projects:number};
 const aggregates=['overview','tasks','employees','projects'].includes(section)?await prisma.$queryRaw<Counts[]>`SELECT t."projectId",t."assigneeId", count(*)::int total, count(*) FILTER(WHERE t.status='DONE')::int done, count(*) FILTER(WHERE t.status<>'DONE')::int active, count(*) FILTER(WHERE t.status<>'DONE' AND t."dueDate"<${today}::date)::int overdue, count(*) FILTER(WHERE t.status<>'DONE' AND btrim(t."blockedReason")<>'')::int blocked, count(*) FILTER(WHERE t.status<>'DONE' AND t."assigneeId" IS NULL)::int unassigned, count(DISTINCT t."uptsContractId")::int projects ${from} GROUP BY t."projectId",t."assigneeId"`:[];
 aggregateMs=performance.now()-started-accessMs-scopeMs;
 const sum=(rows:Counts[])=>{const r={...emptySummary};for(const x of rows)for(const key of ['total','done','active','overdue','blocked','unassigned'] as const)r[key]+=x[key];r.percent=r.total?Math.round(r.done/r.total*100):0;return r;};
 const summary=sum(aggregates),stats=Object.fromEntries(ids.map(id=>[id,sum(aggregates.filter(x=>x.projectId===id))]));
 const persons=new Map(projects.flatMap(p=>[p.owner,...p.members.map(m=>m.user)]).map(u=>[u.id,u]));
 const assigneeIds=[...new Set(aggregates.flatMap(r=>r.assigneeId&&!persons.has(r.assigneeId)?[r.assigneeId]:[]))];
 if(assigneeIds.length)for(const u of await prisma.user.findMany({where:{id:{in:assigneeIds}},select:userSelect}))persons.set(u.id,u);
 const employees=[...persons.values()].filter(u=>!employeeId||u.id===employeeId).map(user=>{const rows=aggregates.filter(r=>r.assigneeId===user.id);return {user,...sum(rows),projects:rows.reduce((n,r)=>n+r.projects,0)};}).sort((a,b)=>b.overdue-a.overdue||b.active-a.active||a.user.id-b.user.id);
 let taskIds:number[]=[],attentionIds:number[]=[],nearestIds:number[]=[];
 let page=pageWindow(section==='tasks'?summary.total:0,requested,size);
 if(section==='tasks')taskIds=(await prisma.$queryRaw<{id:number}[]>`SELECT t.id ${from} ORDER BY t."dueDate" ASC NULLS LAST,t.id LIMIT ${size} OFFSET ${page.start}`).map(r=>r.id);
 if(section==='overview'){
  attentionIds=(await prisma.$queryRaw<{id:number}[]>`SELECT t.id ${from} AND t.status<>'DONE' AND (t."blockedReason"<>'' OR t."dueDate"<${today}::date) ORDER BY t."dueDate" ASC NULLS LAST,t.id LIMIT 6`).map(r=>r.id);
  nearestIds=(await prisma.$queryRaw<{id:number}[]>`SELECT t.id ${from} AND t.status<>'DONE' AND t."dueDate" IS NOT NULL ORDER BY t."dueDate",t.id LIMIT 5`).map(r=>r.id);
  taskIds=[...new Set([...attentionIds,...nearestIds])];
 }
 const tasks=taskIds.length?await prisma.workTask.findMany({where:{id:{in:taskIds},deletedAt:null,project:projectWhere(a)},include:{uptsContract:{select:contractSelect},assignee:{select:userSelect},participants:{select:{userId:true}},_count:{select:{comments:true}}}}):[];
 const order=new Map(taskIds.map((id,i)=>[id,i]));tasks.sort((a,b)=>order.get(a.id)!-order.get(b.id)!);
 let contractIds:number[]=contractId?[contractId]:[];
 if(section==='overview'&&!contractId)contractIds=(await prisma.$queryRaw<{id:number}[]>`SELECT c.id FROM upts_contracts c JOIN work_projects p ON p.id=c."projectId" WHERE ${contractsWhere} ORDER BY c.id DESC LIMIT 6`).map(c=>c.id);
 if(section==='tasks')contractIds=[...new Set([...contractIds,...tasks.flatMap(t=>t.uptsContractId?[t.uptsContractId]:[])])];
 const contracts=contractIds.length?await prisma.uptsContract.findMany({where:{id:{in:contractIds},deletedAt:null,project:{project:projectWhere(a)}}}):[];
 const [objectCount]=await prisma.$queryRaw<{total:number}[]>`SELECT count(*)::int total FROM upts_contracts c JOIN work_projects p ON p.id=c."projectId" WHERE ${contractsWhere}`;
 const visibleIds=contracts.map(c=>c.id);
 const [statuses,details]=section==='overview'?await Promise.all([objectSummaries(prisma,visibleIds),registryDetails(prisma,visibleIds)]):[new Map(),{authors:new Map(),upcoming:new Map()}];
 const objectWhere={projectId:{in:ids}};
 const taskLinkIds=[...new Set(tasks.flatMap(t=>t.uptsObjectId?[t.uptsObjectId]:[]))];
 let links:Awaited<ReturnType<typeof prisma.uptsProjectObject.findMany>>=taskLinkIds.length?await prisma.uptsProjectObject.findMany({where:{id:{in:taskLinkIds},projectId:{in:ids}},include:{object:true}}):[];
 const readinessRows=section==='overview'&&(projectId||contractId)?await prisma.$queryRaw<{projectId:number;total:number;cadastral:number;rights:number;restrictions:number;documents:number;handover:number}[]>`SELECT "projectId",count(*)::int total,count(*) FILTER(WHERE cadastral='DONE')::int cadastral,count(*) FILTER(WHERE rights='DONE')::int rights,count(*) FILTER(WHERE restrictions='DONE')::int restrictions,count(*) FILTER(WHERE documents='DONE')::int documents,count(*) FILTER(WHERE handover='DONE')::int handover FROM upts_project_objects WHERE "projectId" IN (${Prisma.join(ids)}) GROUP BY "projectId"`:[];
 const readiness=Object.fromEntries(readinessRows.map(r=>[r.projectId,r]));
 if(section==='objects'){
  const assets=await assetPage(ids,{contractId,employeeId,text,documentType,status},requested,size);
  page=assets.page;links=assets.links;
 }
 const contractCounts=section==='projects'?await prisma.uptsContract.groupBy({by:['projectId'],where:{projectId:{in:ids},deletedAt:null},_count:{_all:true}}):[];
 const linkCounts=section==='projects'?await prisma.uptsProjectObject.groupBy({by:['projectId'],where:objectWhere,_count:{_all:true}}):[];
 const projectStats=Object.fromEntries(ids.map(id=>[id,{...stats[id],contracts:contractCounts.find(r=>r.projectId===id)?._count._all||0,objects:linkCounts.find(r=>r.projectId===id)?._count._all||0}]));
 return finish({projects:projects.map(p=>({...projectDTO(p,a),upts:{...p.upts,objects:links.filter(o=>o.projectId===p.id),contracts:contracts.filter(c=>c.projectId===p.id).map(c=>({...c,author:details.authors.get(c.id)||null,upcomingWorks:details.upcoming.get(c.id)||[],objectStatus:statuses.get(c.id)?.status,workProgress:statuses.get(c.id)?.progress}))}})),tasks:tasks.map(t=>({...t,...taskRights({...t,project:byId.get(t.projectId!)!},a),project:{id:t.projectId,name:byId.get(t.projectId!)!.name,color:byId.get(t.projectId!)!.color}})),today,screen:{section,summary,objectIds:contractIds,objectTotal:objectCount?.total||0,readiness,employees,attentionIds,nearestIds,projectStats,page:{total:page.total,page:page.page,pageSize:size}}});
}
