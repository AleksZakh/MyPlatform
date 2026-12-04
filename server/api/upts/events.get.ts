import {defineEventHandler,getQuery,createError} from 'h3';
import {Prisma} from '@prisma/client';
import {prisma} from '../../utils/prisma';
import {uptsActor} from '../../services/upts-access';
import {projectWhere} from '../../services/work/policy';
export default defineEventHandler(async event=>{
 const a=await uptsActor(event),q=getQuery(event),page=Math.min(100000,Math.max(1,Math.floor(Number(q.page)||1))),pageSize=50;
 const projects=await prisma.workProject.findMany({where:{...projectWhere(a),upts:{isNot:null}},select:{id:true}}),ids=projects.map(p=>p.id);
 const projectIds=ids.length?Prisma.join(ids):Prisma.sql`NULL`;
 const conditions:Prisma.Sql[]=[Prisma.sql`(
  (l."entityType"='UptsContract' AND EXISTS(SELECT 1 FROM upts_contracts c WHERE c.id=l."entityId" AND c."projectId" IN (${projectIds}))) OR
  (l."entityType"='WorkTask' AND EXISTS(SELECT 1 FROM work_tasks t JOIN upts_contracts c ON c.id=t."uptsContractId" WHERE t.id=l."entityId" AND c."projectId" IN (${projectIds}))) OR
  (l."entityType" IN ('WorkProject','UptsProject') AND l."entityId" IN (${projectIds})) OR
  (l."entityType"='UptsProjectObject' AND EXISTS(SELECT 1 FROM upts_project_objects o WHERE o.id=l."entityId" AND o."projectId" IN (${projectIds}))) OR
  (l."entityType"='UptsObject' AND EXISTS(SELECT 1 FROM upts_project_objects o WHERE o."objectId"=l."entityId" AND o."projectId" IN (${projectIds}))) OR
  (l."entityType"='WorkProjectFile' AND l."entityId" IN (${projectIds}) AND l."afterData"->>'scope'='SHARED') OR
  (l."entityType" IN ('UptsExport','UptsReport') AND l."actorUserId"=${a.id}) OR
  l."entityType" IN ('UptsWorkDefinition','UptsWorkTemplate','UptsLibraryWork','UptsTemplate')
 )`];
 if(q.action)conditions.push(Prisma.sql`l.action=${String(q.action).slice(0,60)}`);
 const search=String(q.search||'').trim().slice(0,200);if(search){const term='%'+search.replace(/[\\%_]/g,'\\$&')+'%';conditions.push(Prisma.sql`(l.note ILIKE ${term} OR l."actorEmail" ILIKE ${term} OR l."actorLogin" ILIKE ${term})`);}
 const day=(v:unknown,end=false)=>{if(!v)return undefined;const s=String(v);if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||Number.isNaN(Date.parse(s)))throw createError({statusCode:400,message:'Неверная дата.'});return new Date(s+(end?'T23:59:59.999+03:00':'T00:00:00+03:00'));};
 const from=day(q.from),to=day(q.to,true);if(from&&to&&from>to)throw createError({statusCode:400,message:'Начало периода позже окончания.'});if(from)conditions.push(Prisma.sql`l.timestamp>=${from}`);if(to)conditions.push(Prisma.sql`l.timestamp<=${to}`);
 const where=Prisma.join(conditions,' AND ');
 const [count,items]=await Promise.all([
  prisma.$queryRaw<{total:number}[]>`SELECT count(*)::int total FROM audit_logs l WHERE ${where}`,
  prisma.$queryRaw<{id:number;timestamp:Date;actorEmail:string;actorLogin:string|null;actorUserId:number|null;action:string;result:string|null;entityType:string|null;entityId:number|null;note:string|null}[]>`SELECT l.id,l.timestamp,l."actorEmail",l."actorLogin",l."actorUserId",l.action,l.result,l."entityType",l."entityId",l.note FROM audit_logs l WHERE ${where} ORDER BY l.timestamp DESC,l.id DESC LIMIT ${pageSize} OFFSET ${(page-1)*pageSize}`
 ]);
 const users=await prisma.user.findMany({where:{id:{in:items.flatMap(i=>i.actorUserId?[i.actorUserId]:[])}},select:{id:true,fullName:true}}),names=new Map(users.map(u=>[u.id,u.fullName]));
 return {items:items.map(i=>({...i,actorName:(i.actorUserId?names.get(i.actorUserId):null)||i.actorLogin||i.actorEmail})),total:count[0]?.total||0,page,pageSize};
});
