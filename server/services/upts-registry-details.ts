import type {Prisma} from '@prisma/client';
import {userSelect} from './work/service';
export async function registryDetails(db:Prisma.TransactionClient,ids:number[]){
 if(!ids.length)return {authors:new Map(),upcoming:new Map()};
 const [logs,tasks]=await Promise.all([
  db.auditLog.findMany({where:{entityType:'UptsContract',entityId:{in:ids},action:'CREATE',OR:[{result:'SUCCESS'},{result:null}]},select:{entityId:true,actorUserId:true},orderBy:{id:'asc'}}),
  db.workTask.findMany({where:{uptsContractId:{in:ids},deletedAt:null,status:'TODO'},select:{id:true,uptsContractId:true,title:true,dueDate:true},orderBy:[{dueDate:{sort:'asc',nulls:'last'}},{id:'asc'}]})
 ]);
 const creatorIds=new Map<number,number>();for(const log of logs)if(log.entityId&&log.actorUserId&&!creatorIds.has(log.entityId))creatorIds.set(log.entityId,log.actorUserId);
 const people=creatorIds.size?await db.user.findMany({where:{id:{in:[...new Set(creatorIds.values())]}},select:userSelect}):[];
 const byId=new Map(people.map(p=>[p.id,p]));
 const authors=new Map([...creatorIds].map(([id,userId])=>[id,byId.get(userId)||null]));
 const upcoming=new Map<number,{id:number;title:string;dueDate:string|null}[]>();
 for(const task of tasks){if(!task.uptsContractId)continue;const list=upcoming.get(task.uptsContractId)||[];if(list.length<2)list.push({id:task.id,title:task.title,dueDate:task.dueDate?.toISOString().slice(0,10)||null});upcoming.set(task.uptsContractId,list);}
 return {authors,upcoming};
}
