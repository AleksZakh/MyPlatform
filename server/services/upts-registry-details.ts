import {Prisma} from '@prisma/client';
import {userSelect} from './work/service';
export async function registryDetails(db:Prisma.TransactionClient,ids:number[]){
 if(!ids.length)return {authors:new Map(),upcoming:new Map()};
 const [logs,tasks]=await Promise.all([
  db.$queryRaw<{entityId:number;actorUserId:number|null}[]>(Prisma.sql`SELECT x.* FROM (VALUES ${Prisma.join(ids.map(id=>Prisma.sql`(${id}::int)`))}) ids(id)
    CROSS JOIN LATERAL (SELECT "entityId","actorUserId" FROM audit_logs WHERE "entityId"=ids.id AND "entityType"='UptsContract' AND action='CREATE' AND (result='SUCCESS' OR result IS NULL) AND "actorUserId" IS NOT NULL ORDER BY id LIMIT 1) x`),
  db.$queryRaw<{id:number;uptsContractId:number;title:string;status:'TODO'|'IN_PROGRESS';dueDate:Date|null}[]>(Prisma.sql`SELECT x.* FROM (VALUES ${Prisma.join(ids.map(id=>Prisma.sql`(${id}::int)`))}) ids(id)
    CROSS JOIN LATERAL (SELECT id,"uptsContractId",title,status,"dueDate" FROM work_tasks WHERE "uptsContractId"=ids.id AND "deletedAt" IS NULL AND status IN ('TODO','IN_PROGRESS') ORDER BY CASE WHEN status='IN_PROGRESS' THEN 0 ELSE 1 END,"dueDate" ASC NULLS LAST,id LIMIT 2) x`)

 ]);
 const creatorIds=new Map<number,number>();for(const log of logs)if(log.entityId&&log.actorUserId&&!creatorIds.has(log.entityId))creatorIds.set(log.entityId,log.actorUserId);
 const people=creatorIds.size?await db.user.findMany({where:{id:{in:[...new Set(creatorIds.values())]}},select:userSelect}):[];
 const byId=new Map(people.map(p=>[p.id,p]));
 const authors=new Map([...creatorIds].map(([id,userId])=>[id,byId.get(userId)||null]));
 const upcoming=new Map<number,{id:number;title:string;status:'TODO'|'IN_PROGRESS';dueDate:string|null}[]>();
 for(const task of tasks){if(!task.uptsContractId)continue;const list=upcoming.get(task.uptsContractId)||[];if(list.length<2)list.push({id:task.id,title:task.title,status:task.status,dueDate:task.dueDate?.toISOString().slice(0,10)||null});upcoming.set(task.uptsContractId,list);}
 return {authors,upcoming};
}
