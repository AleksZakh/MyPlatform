import { resolveUptsMembership } from '../upts-membership';
import { hasUptsMembership } from '../upts-membership';
import { orderedTaskIds } from './task-order';
import { createError, getQuery, type H3Event } from 'h3';
import { Prisma } from '@prisma/client';
import { prisma } from '../../utils/prisma';
import { writeAuditEvent } from '../../utils/auditLog';
import { workActor, hasWorkGrant } from './access';
import { ensureProjectDirectory } from './file-storage';
import { projectWhere, taskWhere, projectRole, managesProject, createsTask, taskRights, type Actor } from './policy';
import { parse, projectInput, taskInput, taskMove, memberInput, removeMemberInput, versionInput, archiveInput, commentInput, dbDay, positiveId } from './input';
export const userSelect={id:true,login:true,fullName:true} as const;
export const projectInclude={upts:{select:{projectId:true}},group:{select:{id:true,name:true,isActive:true}},owner:{select:userSelect},department:{select:{id:true,key:true,name:true}},members:{include:{user:{select:userSelect}}}} as const;
export const contractSelect={id:true,number:true,name:true,color:true} as const;
const taskInclude={uptsContract:{select:contractSelect},project:{include:projectInclude},assignee:{select:userSelect},participants:{select:{userId:true}},_count:{select:{comments:true}}} as const;
type DB=Prisma.TransactionClient;
type Project=Prisma.WorkProjectGetPayload<{include:typeof projectInclude}>;
type Task=Prisma.WorkTaskGetPayload<{include:typeof taskInclude}>;
export function fail(statusCode:number,message:string):never {throw createError({statusCode,message});}
export function version(current:number,requested:number|undefined){if(current!==requested)fail(409,'Запись уже изменилась. Обновите список и откройте её заново.');}
export const projectDTO=(p:Project,a:Actor)=>({...p,canManage:managesProject(p,a),canDeleteObjects:managesProject(p,a)&&(!p.upts||a.uptsRights?.DELETE!==false),canCreateTask:createsTask(p,a),role:projectRole(p,a)});
const taskDTO=(t:Task,a:Actor)=>({...t,...taskRights(t,a),project:t.project ? {id:t.project.id,name:t.project.name,color:t.project.color}:null});
export async function visibleProject(db:DB,id:number,a:Actor){
 if(a.uptsMember){const user=await db.user.findUnique({where:{id:a.id},select:{id:true,status:true,department:{select:{key:true,name:true,isActive:true}}}});a={...a,uptsStaff:a.uptsRights?.VIEW!==false&&await hasUptsMembership(db,user,false,a.directoryGroupIds),uptsMember:a.uptsRights?.VIEW!==false&&await hasUptsMembership(db,user,!!a.isSystemAdmin,a.directoryGroupIds)};}
 const p=await db.workProject.findFirst({where:{id,...projectWhere(a)},include:projectInclude});if(p?.upts)await a.requireUpts?.();return p || fail(404,'Проект не найден или недоступен.');}
export async function visibleTask(db:DB,id:number,a:Actor){const t=await db.workTask.findFirst({where:{id,...taskWhere(a)},include:taskInclude});if(t?.project?.upts)await a.requireUpts?.();return t || fail(404,'Задача не найдена или недоступна.');}
export async function activeUsers(db:DB,ids:number[]){if(!ids.length)return;const unique=[...new Set(ids)];const n=await db.user.count({where:{id:{in:unique},status:'ACTIVE'}});if(n!==unique.length)fail(400,'Один из участников неактивен или не найден.');}
function auditSnapshot(value:unknown):Prisma.InputJsonValue {
 const v=value as Record<string,any>; const result:Record<string,any>={};
 for(const key of ['objectDetails','uptsWorkMeta','color','contractType','uptsContractId','title','items','created','templateId','workIds','active','upts','objectId','goal','cadastral','rights','restrictions','documents','handover','note','number','counterparty','name','id','version','status','priority','scope','visibility','projectId','departmentId','assigneeId','archivedAt','deletedAt','plannedDate','startDate','dueDate','invitationId','userId','groupId','addedIds','role','expiresAt'])if(v?.[key]!==undefined)result[key]=v[key];
 if(Array.isArray(v?.members))result.members=v.members.map((m:any)=>({userId:m.userId,role:m.role}));
 return JSON.parse(JSON.stringify(result));
}
export async function mutation<T>(event:H3Event,actor:Actor,entity:string,action:string,fn:(tx:DB)=>Promise<{id:number;value:T;changed?:boolean}>) {
 return prisma.$transaction(async tx=>{
  // One short module lock makes membership revocation and task writes atomic across workers.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261019)`;
  const r=await fn(tx);
  const upts=entity.startsWith('Upts') || (entity==='WorkProject' && !!await tx.uptsProject.findUnique({where:{projectId:r.id},select:{projectId:true}})) || (entity==='WorkTask' && !!(await tx.workTask.findUnique({where:{id:r.id},select:{uptsContractId:true}}))?.uptsContractId);
  if(upts)await actor.requireUpts?.(['INVITE_ACCEPT','INVITE_DECLINE'].includes(action)?'VIEW':action==='CREATE'?'CREATE':action==='DELETE'?'DELETE':'UPDATE');
  if(r.changed!==false)await writeAuditEvent({event,db:tx,actorUserId:actor.id,category:'DATA',result:'SUCCESS',resourceKey:upts?'upts.objects':'projects.shared',entityType:entity,entityId:r.id,action,afterData:auditSnapshot(r.value),note:(upts?'УПТС: ':'Задачи и проекты: ')+action});
  return r.value;
 },{maxWait:5000,timeout:15000});
}
export async function context(event:H3Event){
 const a=await workActor(event);
 const [departments,groups,canCreateShared,canAssign]=await Promise.all([prisma.department.findMany({where:{isActive:true},select:{id:true,key:true,name:true},orderBy:{name:'asc'}}),prisma.spaceGroup.findMany({where:{isActive:true},select:{id:true,name:true},orderBy:{name:'asc'}}),hasWorkGrant(event,'CREATE'),hasWorkGrant(event,'UPDATE')]);
 return {userId:a.id,department:departments.find(d=>d.id===a.departmentId)||null,departments,groups,canCreateShared,canAssign,uptsRights:a.uptsRights,isSystemAdmin:a.isSystemAdmin};
}
export async function people(event:H3Event){
 await workActor(event);const q=getQuery(event);const term=String(q.q||'').trim().slice(0,100);
 const page=q.page?positiveId(q.page):1;
 const where:Prisma.UserWhereInput={status:'ACTIVE',...(term?{OR:[{fullName:{contains:term,mode:'insensitive'}},{login:{contains:term,mode:'insensitive'}}]}:{})};
 const [items,total]=await Promise.all([prisma.user.findMany({where,select:userSelect,orderBy:[{fullName:'asc'},{id:'asc'}],take:40,skip:(page-1)*40}),prisma.user.count({where})]);return {items,total,page};
}
export async function projects(event:H3Event){
 const a=await workActor(event);const q=getQuery(event);const page=q.page?positiveId(q.page):1;
 const where:Prisma.WorkProjectWhereInput={...projectWhere(a),archivedAt:q.archived==='1'?{not:null}:null};
 if(q.departmentId)where.departmentId=positiveId(q.departmentId);
 const [rows,total]=await Promise.all([prisma.workProject.findMany({where,include:projectInclude,orderBy:[{updatedAt:'desc'},{id:'desc'}],take:100,skip:(page-1)*100}),prisma.workProject.count({where})]);
 return {items:rows.map(p=>projectDTO(p,a)),total,page};
}
export async function getProject(event:H3Event,id:number){const a=await workActor(event);return projectDTO(await visibleProject(prisma,id,a),a);}
export async function saveProject(event:H3Event,raw:unknown,id?:number){
 const a=await workActor(event),v=parse(projectInput,raw);
 if(v.upts&&!a.uptsMember)fail(403,'Нет доступа к созданию проектов УПТС. Обратитесь к администратору.');
 const groupId=v.groupId===undefined?undefined:v.groupId;
 const uptsScope=v.scope==='UPTS_DEPARTMENT'||v.scope==='UPTS_ALL';
 if(uptsScope&&!a.uptsMember)fail(403,'Нет доступа к УПТС.');
 const shared=v.scope!=='PRIVATE';const grant=shared?await hasWorkGrant(event,'CREATE'):false;
 return mutation(event,a,'WorkProject',id?'UPDATE':'CREATE',async tx=>{
  const old=id?await visibleProject(tx,id,a):await tx.workProject.findUnique({where:{clientKey:v.clientKey},include:projectInclude});
  if(!id&&old){if(old.ownerId!==a.id)fail(409,'Ключ операции уже использован.');await visibleProject(tx,old.id,a);await ensureProjectDirectory(old.id);return {id:old.id,value:projectDTO(old,a),changed:false};}
  if(uptsScope&&(!v.upts&&(!old||!await tx.uptsProject.findUnique({where:{projectId:old.id}}))))fail(400,'Видимость УПТС доступна только для договоров УПТС.');
  if(uptsScope&&(v.departmentId||groupId))fail(400,'Состав УПТС определяется подразделением и группами УПТС.');
  const selectedGroupId=groupId===undefined?(old?.groupId??null):groupId;
  if(old){if(!managesProject(old,a))fail(403,'Изменять проект может руководитель.');version(old.version,v.version);if(old.archivedAt)fail(409,'Сначала восстановите проект из архива.');
   if(old.ownerId!==a.id&&(old.scope!==v.scope||old.departmentId!==v.departmentId||old.groupId!==selectedGroupId))fail(403,'Видимость и принадлежность изменяет владелец проекта.');}
  if(shared&&(!old||old.scope==='PRIVATE'||old.departmentId!==v.departmentId||old.groupId!==selectedGroupId||old.scope!==v.scope)&&!grant&&!(a.uptsMember&&old?.ownerId===a.id&&await tx.uptsProject.findUnique({where:{projectId:old.id}})&&['TEAM','UPTS_DEPARTMENT','UPTS_ALL'].includes(v.scope)))fail(403,'Создание общих проектов разрешает администратор.');
  if(v.scope==='PRIVATE'&&(v.departmentId||selectedGroupId||old?.members.length||(old&&await tx.workProjectInvitation.count({where:{projectId:old.id,status:{in:['PENDING','SENDING']},expiresAt:{gt:new Date()}}}))))fail(400,'Личный проект не может иметь подразделение, группу, участников или действующие приглашения. Сначала исключите участников и отмените приглашения.');
  if(v.departmentId&&selectedGroupId)fail(400,'Выберите подразделение или группу, не оба одновременно.');
  if(v.scope==='GROUP'&&!selectedGroupId)fail(400,'Выберите группу Space.');
  if(selectedGroupId){const group=await tx.spaceGroup.findFirst({where:{id:selectedGroupId,isActive:true}});if(!group)fail(400,'Группа не найдена или выключена.');}
  if(v.scope==='DEPARTMENT'&&!v.departmentId)fail(400,'Выберите подразделение.');
  if(v.departmentId){const dep=await tx.department.findFirst({where:{id:v.departmentId,isActive:true}});if(!dep)fail(400,'Подразделение недоступно.');
   // Shared-project CREATE grants selection of any active owning department.
  }
  const data={name:v.name,description:v.description,color:v.color,scope:v.scope,departmentId:v.departmentId,groupId:selectedGroupId,startDate:dbDay(v.startDate),dueDate:dbDay(v.dueDate)};
  const p=id?await tx.workProject.update({where:{id},data:{...data,version:{increment:1}},include:projectInclude}):await tx.workProject.create({data:{...data,ownerId:a.id,clientKey:v.clientKey},include:projectInclude});
  if(v.upts)await tx.uptsProject.upsert({where:{projectId:p.id},create:{projectId:p.id,...v.upts,receivedDate:dbDay(v.upts.receivedDate)},update:{...v.upts,receivedDate:dbDay(v.upts.receivedDate)}});
  await ensureProjectDirectory(p.id);
  return {id:p.id,value:{...projectDTO(p,a),...(v.upts?{upts:v.upts}:{})}};
 });
}
export async function archiveProject(event:H3Event,id:number,raw:unknown){const a=await workActor(event),v=parse(archiveInput,raw);
 return mutation(event,a,'WorkProject',v.archived?'ARCHIVE':'RESTORE',async tx=>{const p=await visibleProject(tx,id,a);if(!managesProject(p,a))fail(403,'Недостаточно прав.');version(p.version,v.version);
 const result=await tx.workProject.update({where:{id},data:{archivedAt:v.archived?new Date():null,version:{increment:1}},include:projectInclude});return {id,value:projectDTO(result,a)};});}
export async function saveMember(event:H3Event,id:number,raw:unknown){const a=await workActor(event),v=parse(memberInput,raw);
 return mutation(event,a,'WorkProject','MEMBER',async tx=>{const p=await visibleProject(tx,id,a);if(!managesProject(p,a)||p.archivedAt)fail(403,'Недостаточно прав.');version(p.version,v.version);
 if(p.scope==='PRIVATE')fail(400,'Сначала сделайте проект общим.');if(v.userId===p.ownerId)fail(400,'Владелец проекта сохраняет свои полномочия.');
 const old=p.members.find(m=>m.userId===v.userId);if(p.ownerId!==a.id&&(v.role==='MANAGER'||old?.role==='MANAGER'))fail(403,'Руководителей назначает владелец проекта.');
 await activeUsers(tx,[v.userId]);await tx.workProjectInvitation.updateMany({where:{projectId:id,userId:v.userId,status:{in:['PENDING','SENDING']}},data:{status:'CANCELLED',respondedAt:new Date()}});await tx.workProjectMember.upsert({where:{projectId_userId:{projectId:id,userId:v.userId}},create:{projectId:id,userId:v.userId,role:v.role},update:{role:v.role}});
 const r=await tx.workProject.update({where:{id},data:{version:{increment:1}},include:projectInclude});return {id,value:projectDTO(r,a)};});}
export async function removeMember(event:H3Event,id:number,raw:unknown){const a=await workActor(event),v=parse(removeMemberInput,raw);
 return mutation(event,a,'WorkProject','MEMBER_REMOVE',async tx=>{const p=await visibleProject(tx,id,a);if(!managesProject(p,a)||p.archivedAt)fail(403,'Недостаточно прав.');version(p.version,v.version);
 if(v.userId===p.ownerId)fail(400,'Нельзя исключить владельца.');const member=p.members.find(m=>m.userId===v.userId);if(!member)fail(404,'Участник не найден.');
 if(member.role==='MANAGER'&&p.ownerId!==a.id)fail(403,'Руководителей исключает владелец.');
 const open={projectId:id,assigneeId:v.userId,deletedAt:null,status:{not:'DONE'}};
 const count=await tx.workTask.count({where:open});
 if(count){if(!v.reassignTo||v.reassignTo===v.userId)fail(409,`У сотрудника ${count} незавершённых задач. Выберите нового исполнителя.`);
 if(v.reassignTo!==p.ownerId&&!p.members.some(m=>m.userId===v.reassignTo&&['MANAGER','MEMBER'].includes(m.role)))fail(400,'Исполнитель должен входить в команду проекта.');
 await activeUsers(tx,[v.reassignTo]);await tx.workTask.updateMany({where:open,data:{assigneeId:v.reassignTo,version:{increment:1}}});}
 await tx.workProjectMember.delete({where:{projectId_userId:{projectId:id,userId:v.userId}}});
 await tx.workProjectInvitation.updateMany({where:{projectId:id,userId:v.userId,status:{in:['PENDING','SENDING']}},data:{status:'CANCELLED',respondedAt:new Date()}});
 const result=await tx.workProject.update({where:{id},data:{version:{increment:1}},include:projectInclude});return {id,value:projectDTO(result,a)};});}
export async function tasks(event:H3Event){const a=await workActor(event),q=getQuery(event);const page=q.page?positiveId(q.page):1;
 const conditions:Prisma.WorkTaskWhereInput[]=[taskWhere(a)];
 if(q.projectId){const p=await visibleProject(prisma,positiveId(q.projectId),a);conditions.push({projectId:p.id});}
 else if(q.departmentId){const dep=positiveId(q.departmentId);conditions.push({OR:[{project:{departmentId:dep}},{projectId:null,departmentId:dep}]});}
 else conditions.push({OR:[{assigneeId:a.id},{creatorId:a.id},{participants:{some:{userId:a.id}}}]});
 if(q.completed!=='1')conditions.push({status:{not:'DONE'}});
 if(q.q)conditions.push({title:{contains:String(q.q).slice(0,200),mode:'insensitive'}});
 const order=q.order==='timeline'?'timeline':'schedule';
 if(order==='timeline')conditions.push({OR:[{startDate:{not:null}},{dueDate:{not:null}}]});
 if(q.order!==undefined&&!['timeline','schedule'].includes(String(q.order)))fail(400,'Неизвестный порядок задач.');
 if(page>10000)fail(400,'Уточните фильтр задач.');
 const where={AND:conditions};
 const [ids,total]=await Promise.all([orderedTaskIds(prisma,where,order,page),prisma.workTask.count({where})]);
 const found=ids.length?await prisma.workTask.findMany({where:{AND:[where,{id:{in:ids}}]},include:taskInclude}):[];
 const rank=new Map(ids.map((id,index)=>[id,index]));
 const rows=found.sort((a,b)=>rank.get(a.id)!-rank.get(b.id)!);
 return {items:rows.map(t=>taskDTO(t,a)),total,page};}
export async function getTask(event:H3Event,id:number){const a=await workActor(event);const t=await visibleTask(prisma,id,a);
 const result={...taskDTO(t,a),clientKey:t.clientKey};
 if(t.uptsContractId){await writeAuditEvent({event,actorUserId:a.id,category:'DATA',result:'SUCCESS',resourceKey:'upts.objects',entityType:'WorkTask',entityId:t.id,action:'VIEW',note:'УПТС: просмотр карточки работы'});const {uptsWorkAccess,checkWorkResult}=await import('../upts-workflow');const access=await uptsWorkAccess(prisma,t,a);return {...result,canEdit:access.canEditWork,canEditDetails:access.canEditWork,canAssignUpts:access.canAssign,canDelete:access.canDelete,resultCheck:await checkWorkResult(prisma,t.id,(t.uptsWorkMeta||{}) as any)};}
 return result;}
export async function saveTask(event:H3Event,raw:unknown,id?:number){const a=await workActor(event),v=parse(taskInput,raw);
 const needsShared=!v.projectId&&(v.visibility!=='PRIVATE'||(v.assigneeId!==null&&v.assigneeId!==a.id));
 const grant=needsShared?await hasWorkGrant(event,'UPDATE'):false;
 const target=v.assigneeId&&a.uptsMember ? await prisma.user.findUnique({where:{id:v.assigneeId},include:{department:true}}) : null;
 const targetMembership=target ? await resolveUptsMembership(event,target,false) : null;
 return mutation(event,a,'WorkTask',id?'UPDATE':'CREATE',async tx=>{
 const old=id?await visibleTask(tx,id,a):await tx.workTask.findUnique({where:{clientKey:v.clientKey},include:taskInclude});
 if(!id&&old){if(old.creatorId!==a.id||old.deletedAt||!(await tx.workTask.findFirst({where:{id:old.id,...taskWhere(a)}})))fail(409,'Ключ операции уже использован.');return {id:old.id,value:taskDTO(old,a),changed:false};}
 if(old?.uptsContractId)fail(400,'Изменяйте работу через карточку УПТС. Статус определяется результатом.');
 if(old){if(!taskRights(old,a).canEditDetails)fail(403,'Недостаточно прав для изменения задачи.');version(old.version,v.version);}
 const project=v.projectId?await visibleProject(tx,v.projectId,a):null;
 if(old?.projectId!==v.projectId&&old?.project&&!managesProject(old.project,a))fail(403,'Переносить задачи из проекта может руководитель.');
 if(project){if(!createsTask(project,a))fail(403,'В проекте нет права на изменение задач.');
 if(v.visibility!=='PROJECT'||v.departmentId||v.participantIds.length)fail(400,'Доступ к задаче определяется проектом.');
 if(v.assigneeId&&v.assigneeId!==project.ownerId&&!project.members.some(m=>m.userId===v.assigneeId&&['MANAGER','MEMBER'].includes(m.role))){
  const upts=await tx.uptsProject.findUnique({where:{projectId:project.id}});
  if(!upts||!managesProject(project,a))fail(400,'Выберите исполнителя из команды проекта.');
  if(project.scope==='PRIVATE')fail(400,'Для назначения другого исполнителя сначала измените видимость договора с «Только мне».');
  if(targetMembership?.unavailable)fail(503,'Не удалось проверить группу исполнителя в AD. Повторите позже.');
  const current=await tx.user.findUnique({where:{id:v.assigneeId},include:{department:true}});
  if(current?.deletedAt||!targetMembership?.allowed||!await hasUptsMembership(tx,current,false,targetMembership.directoryIds))fail(400,'Исполнитель должен быть активным сотрудником УПТС.');
  const existing=project.members.find(m=>m.userId===v.assigneeId);
  // Never silently upgrade a deliberately assigned observer/curator role.
  if(existing)fail(400,'Сначала измените роль сотрудника в команде договора на «Исполнитель».');
  await tx.workProjectMember.create({data:{projectId:project.id,userId:v.assigneeId,role:'MEMBER'}});
  await tx.workProject.update({where:{id:project.id},data:{version:{increment:1}}});
  await writeAuditEvent({event,db:tx,actorUserId:a.id,category:'DATA',result:'SUCCESS',resourceKey:'projects.shared',entityType:'WorkProject',entityId:project.id,action:'MEMBER',afterData:{userId:v.assigneeId,role:'MEMBER',reason:'Назначение исполнителем работы УПТС'}});
 }
 }else{
 if(v.visibility==='PROJECT')fail(400,'Выберите проект.');
 if(v.visibility==='PRIVATE'&&old&&old.creatorId!==a.id)fail(403,'Личной задачу может сделать только её автор.');
 if(v.visibility==='PRIVATE'&&(v.assigneeId!==a.id||v.participantIds.length||v.departmentId))fail(400,'Личная задача доступна только владельцу.');
 if(v.visibility==='DEPARTMENT'&&(!a.departmentId||v.departmentId!==a.departmentId))fail(403,'Доступны задачи своего активного подразделения.');
 if(v.visibility!=='DEPARTMENT'&&v.departmentId)fail(400,'У этой задачи не должно быть подразделения.');
 if(v.visibility!=='PARTICIPANTS'&&v.participantIds.length)fail(400,'Участники задаются только для совместной задачи.');
 const sharingChanged=!old||old.projectId!==null||old.visibility!==v.visibility||old.departmentId!==v.departmentId||old.assigneeId!==v.assigneeId||old.participants.map(p=>p.userId).sort().join()!==[...v.participantIds].sort().join();
 if(needsShared&&sharingChanged&&!grant)fail(403,'Создание совместных задач и назначение другим сотрудникам разрешает администратор.');
 if(v.visibility==='DEPARTMENT'&&v.assigneeId){const u=await tx.user.findUnique({where:{id:v.assigneeId},select:{departmentId:true}});if(u?.departmentId!==a.departmentId)fail(400,'Исполнитель должен состоять в этом подразделении.');}
 }
 await activeUsers(tx,[...(v.assigneeId?[v.assigneeId]:[]),...v.participantIds]);
 const objectId=v.uptsObjectId===undefined?(old?.projectId===v.projectId?old?.uptsObjectId??null:null):v.uptsObjectId;
 if(objectId&&(!project||!await tx.uptsProjectObject.findFirst({where:{id:objectId,projectId:project.id}})))fail(400,'Объект не принадлежит проекту задачи.');
 const contractId=v.uptsContractId===undefined?(old?.projectId===v.projectId?old?.uptsContractId??null:null):v.uptsContractId;
 if(contractId&&(!project||!await tx.uptsContract.findFirst({where:{id:contractId,projectId:project.id,deletedAt:null}})))fail(400,'Договор не принадлежит проекту задачи.');
 if(!old&&contractId&&project&&!v.assigneeId){const c=await tx.uptsContract.findUniqueOrThrow({where:{id:contractId}});const engineer=(c.objectDetails as {engineerId?:number}|null)?.engineerId;if(engineer){await activeUsers(tx,[engineer]);const {addObjectMember}=await import('../upts-workflow');await addObjectMember(tx,project,engineer);v.assigneeId=engineer;}}
 const data={...(old && old.uptsContractId!==contractId ? {uptsWorkMeta:Prisma.DbNull}:{}),uptsContractId:contractId,uptsObjectId:objectId,title:v.title,description:v.description,kind:v.kind,status:v.status,priority:v.priority,visibility:v.visibility,
 projectId:v.projectId,departmentId:v.departmentId,assigneeId:v.assigneeId,plannedDate:dbDay(v.plannedDate),startDate:dbDay(v.startDate),dueDate:dbDay(v.dueDate),blockedReason:v.blockedReason};
 const saved=id?await tx.workTask.update({where:{id},data:{...data,version:{increment:1}}}):await tx.workTask.create({data:{...data,clientKey:v.clientKey,creatorId:a.id}});
 if(!old&&contractId&&saved.assigneeId){const {queueUptsNotice}=await import('../upts-workflow');await queueUptsNotice(tx,`created:${saved.id}`,a.id,saved.assigneeId,saved.id,`Вам назначена работа «${saved.title}» по объекту УПТС.`);}
 await tx.workTaskParticipant.deleteMany({where:{taskId:saved.id}});
 if(v.participantIds.length)await tx.workTaskParticipant.createMany({data:v.participantIds.map(userId=>({taskId:saved.id,userId}))});
 const t=await tx.workTask.findUniqueOrThrow({where:{id:saved.id},include:taskInclude});return {id:t.id,value:taskDTO(t,a)};
 });}
export async function moveTask(event:H3Event,id:number,raw:unknown){const a=await workActor(event),v=parse(taskMove,raw);
 return mutation(event,a,'WorkTask','UPDATE',async tx=>{const old=await visibleTask(tx,id,a);if(old.uptsContractId&&v.status!==undefined&&v.status!==old.status)fail(400,'Статус работы УПТС изменяется автоматически по результату.');if(!taskRights(old,a).canEdit)fail(403,'Недостаточно прав.');version(old.version,v.version);
 const t=await tx.workTask.update({where:{id},data:{...(v.status!==undefined?{status:v.status}:{}),...(v.plannedDate!==undefined?{plannedDate:dbDay(v.plannedDate)}:{}),version:{increment:1}},include:taskInclude});return {id,value:taskDTO(t,a)};});}
export async function deleteTask(event:H3Event,id:number,raw:unknown){const a=await workActor(event),v=parse(versionInput,raw);
 return mutation(event,a,'WorkTask','DELETE',async tx=>{const old=await visibleTask(tx,id,a);
 const canDelete=old.uptsContractId?(await (await import('../upts-workflow')).uptsWorkAccess(tx,old,a)).canDelete:taskRights(old,a).canDelete;
 if(!canDelete)fail(403,'Недостаточно прав.');version(old.version,v.version);
 await tx.workTask.update({where:{id},data:{deletedAt:new Date(),version:{increment:1}}});return {id,value:{ok:true}};});}
export async function comments(event:H3Event,id:number){const a=await workActor(event);await visibleTask(prisma,id,a);const q=getQuery(event);const after=q.after?positiveId(q.after):0;
 return prisma.workTaskComment.findMany({where:{taskId:id,id:{gt:after}},include:{author:{select:userSelect}},orderBy:{id:'asc'},take:100});}
export async function addComment(event:H3Event,id:number,raw:unknown){const a=await workActor(event),v=parse(commentInput,raw);
 return mutation(event,a,'WorkTask','COMMENT',async tx=>{const t=await visibleTask(tx,id,a);if(!taskRights(t,a).canComment)fail(403,'Нет права на комментарии.');
 const old=await tx.workTaskComment.findUnique({where:{clientKey:v.clientKey}});if(old){if(old.taskId!==id||old.authorId!==a.id)fail(409,'Ключ операции уже использован.');return {id,value:old,changed:false};}
 const c=await tx.workTaskComment.create({data:{...v,taskId:id,authorId:a.id}});return {id,value:c};});}
