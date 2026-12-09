import {uptsRoleAssignee} from '../../shared/utils/upts-assignment';
import {evaluateWorkResult,effectiveCompletionPolicy} from '../../shared/utils/upts-work-results';
import {uptsDay} from './upts-input';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {H3Event} from 'h3';
import type {Prisma} from '@prisma/client';
import {prisma} from '../utils/prisma';
import {writeAuditEvent} from '../utils/auditLog';
import {uptsActor} from './upts-access';
import {uptsPeople} from './upts-people';
import {visibleProject,fail,version,userSelect,projectDTO} from './work/service';
import {managesProject,taskRights,projectRole,type Actor,type ProjectPolicy} from './work/policy';
import {parse} from './work/input';
import type {UptsObjectDetails,UptsWorkMeta} from '../../shared/types/upts-object';
type DB=Prisma.TransactionClient;
const id=z.number().int().positive();
function canManageObject(p:ProjectPolicy,details:UptsObjectDetails|null,a:Actor){
 // Explicit read-only project roles and archives retain their restrictions.
 return a.uptsRights?.UPDATE!==false && !p.archivedAt && !['OBSERVER','CURATOR'].includes(projectRole(p,a)||'') &&
  (managesProject(p,a) || a.isSystemAdmin===true || details?.engineerId===a.id || details?.curatorId===a.id);
}
export function uptsTaskCapabilities(p:ProjectPolicy,details:UptsObjectDetails|null,t:{creatorId:number;assigneeId:number|null;status?:string;uptsWorkMeta?:unknown},a:Actor){
 const rights=taskRights({...t,project:p},a),canAssign=canManageObject(p,details,a);
 const readOnly=!!p.archivedAt || ['OBSERVER','CURATOR'].includes(projectRole(p,a)||'');
 const reviewing=t.status==='REVIEW'&&(t.uptsWorkMeta as UptsWorkMeta|null)?.completionPolicy?.targetStatus==='REVIEW';
 const canEditWork=a.uptsRights?.UPDATE!==false && !reviewing && !readOnly && (canAssign || rights.canEdit || t.assigneeId===a.id);
 return {...rights,canEdit:canEditWork,canEditDetails:canEditWork,canAssignUpts:canAssign,canDelete:a.uptsRights?.DELETE!==false&&!readOnly&&(canAssign||rights.canDelete)};
}
const meta=(v:unknown)=>(v || {}) as UptsWorkMeta;
export async function objectAccess(db:DB,contractId:number,a:Actor){
 const c=await db.uptsContract.findFirst({where:{id:contractId,deletedAt:null}});if(!c)fail(404,'Объект не найден.');
 const p=await visibleProject(db,c.projectId,a);
 const details=c.objectDetails as UptsObjectDetails|null;
 return {c,p,canAssign:canManageObject(p,details,a)};
}
export async function uptsWorkAccess(db:DB,t:{uptsContractId:number|null;creatorId:number;assigneeId:number|null;status?:string;uptsWorkMeta?:unknown},a:Actor){
 if(!t.uptsContractId)fail(404,'Работа не связана с объектом.');
 const access=await objectAccess(db,t.uptsContractId,a);
 const rights=uptsTaskCapabilities(access.p,access.c.objectDetails as UptsObjectDetails|null,t,a);
 return {...access,...rights,canEditWork:rights.canEdit};
}
export async function addObjectMember(db:DB,p:Awaited<ReturnType<typeof visibleProject>>,userId:number){
 if(p.ownerId===userId)return;
 if(p.scope==='PRIVATE')fail(400,'Для назначения другого сотрудника измените видимость объекта.');
 const old=p.members.find(m=>m.userId===userId);
 if(old && !['MANAGER','MEMBER'].includes(old.role))fail(400,'Сотрудник имеет роль наблюдателя. Измените его права в команде объекта.');
 if(!old){await db.workProjectMember.create({data:{projectId:p.id,userId,role:'MEMBER'}});await db.workProject.update({where:{id:p.id},data:{version:{increment:1}}});p.members.push({userId,role:'MEMBER'} as any);}
}
export async function queueUptsNotice(db:DB,eventKey:string,actorId:number,recipientId:number|null,taskId:number,body:string,emailBatchId:string|null=null){
 if(!recipientId)return;
 await db.uptsNotification.upsert({where:{eventKey},create:{id:randomUUID(),eventKey,actorId,recipientId,taskId,emailBatchId,body:body.slice(0,3000)},update:{}});
}
async function audit(db:DB,event:H3Event,a:Actor,entityType:string,entityId:number,action:string,afterData:any){await writeAuditEvent({event,db,actorUserId:a.id,category:'DATA',result:'SUCCESS',resourceKey:'upts.objects',entityType,entityId,action,afterData:JSON.parse(JSON.stringify(afterData)),note:'УПТС: '+action});}
export async function objectDefaults(event:H3Event){
 const a=await uptsActor(event),people=await uptsPeople(event);
 const configured=Number(process.env.UPTS_DEFAULT_ENGINEER_ID || 0);
 const normalize=(s:string)=>s.toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/\s+/g,' ').trim();
 const matches=people.filter(p=>configured?p.id===configured:/^гацаева алена(?: |$)/.test(normalize(p.fullName||'')));
 return {curatorId:a.id,engineerId:matches.length===1?matches[0]!.id:null,warning:matches.length===1?'':'Не удалось однозначно найти Гацаеву Алёну в списке УПТС. Выберите кадастрового инженера вручную.'};
}
export async function objectOverview(event:H3Event,contractId:number){
 const a=await uptsActor(event),{c,p,canAssign}=await objectAccess(prisma,contractId,a);
 const tasks=await prisma.workTask.findMany({where:{uptsContractId:c.id,deletedAt:null},orderBy:{id:'asc'},include:{assignee:{select:userSelect}}});
 tasks.sort((x,y)=>(meta(x.uptsWorkMeta).stageNumber||1)-(meta(y.uptsWorkMeta).stageNumber||1)||x.id-y.id);
 const counts=await prisma.workProjectFile.groupBy({by:['taskId','documentType'],where:{contractId:c.id,deletedAt:null,scope:'SHARED'},_count:{_all:true}});
 const documentGroups=new Map<number,{type:string;count:number}[]>();
 for(const f of counts){if(!f.taskId)continue;const groups=documentGroups.get(f.taskId)||[],type=f.documentType||'Иное',existing=groups.find(g=>g.type===type);if(existing)existing.count+=f._count._all;else groups.push({type,count:f._count._all});documentGroups.set(f.taskId,groups);}
 for(const groups of documentGroups.values())groups.sort((a,b)=>a.type.localeCompare(b.type,'ru'));
 const notifications=canAssign?await prisma.uptsNotification.findMany({where:{taskId:{in:tasks.map(t=>t.id)}},select:{taskId:true,emailSentAt:true,emailSkippedAt:true,chatSentAt:true,lastError:true},orderBy:{createdAt:'desc'},take:100}):[];
 await writeAuditEvent({event,actorUserId:a.id,category:'DATA',result:'SUCCESS',resourceKey:'upts.objects',entityType:'UptsContract',entityId:c.id,action:'VIEW',note:'УПТС: просмотр карточки объекта'});
 return {object:c,project:projectDTO(p,a),canAssign,tasks:tasks.map(t=>({...t,...uptsTaskCapabilities(p,c.objectDetails as UptsObjectDetails|null,t,a),fileCount:counts.filter(f=>f.taskId===t.id).reduce((n,f)=>n+f._count._all,0),documentGroups:documentGroups.get(t.id)||[]})),notifications};
}
export async function assignObjectWorks(event:H3Event,contractId:number,raw:unknown){
 const a=await uptsActor(event),v=parse(z.object({assigneeId:id,tasks:z.array(z.object({id,version:id}).strict()).min(1).max(5000).refine(v=>new Set(v.map(t=>t.id)).size===v.length)}).strict(),raw);
 if(!(await uptsPeople(event)).some(p=>p.id===v.assigneeId))fail(400,'Выберите действующего сотрудника УПТС.');
 return prisma.$transaction(async tx=>{await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261019)`;
 const {c,p,canAssign}=await objectAccess(tx,contractId,a);if(!canAssign)fail(403,'Нет права распределять работы объекта.');
 const tasks=await tx.workTask.findMany({where:{uptsContractId:c.id,deletedAt:null,id:{in:v.tasks.map(t=>t.id)}}});
 if(tasks.length!==v.tasks.length)fail(400,'Некоторые работы отсутствуют в объекте.');
 for(const t of tasks){version(t.version,v.tasks.find(x=>x.id===t.id)!.version);if(t.status==='DONE'||t.status==='CANCELLED')fail(400,'Завершённые и отменённые работы нельзя переназначать.');}
 await addObjectMember(tx,p,v.assigneeId);
 const changed=tasks.filter(t=>t.assigneeId!==v.assigneeId);
 const emailBatchId=changed.length>1?randomUUID():null;
 if(emailBatchId)await tx.uptsNotificationEmailBatch.create({data:{id:emailBatchId,recipientId:v.assigneeId}});
 for(const t of tasks){if(t.assigneeId===v.assigneeId)continue;const after=await tx.workTask.update({where:{id:t.id},data:{assigneeId:v.assigneeId,version:{increment:1}}});await audit(tx,event,a,'WorkTask',t.id,'ASSIGN',after);await queueUptsNotice(tx,`assign:${t.id}:${after.version}`,a.id,v.assigneeId,t.id,`Вам назначена работа «${t.title}» по объекту «${c.number}». Статус: ${t.status==='IN_PROGRESS'?'выполняется':'запланировано'}.`,emailBatchId);}
 return {updated:tasks.length};},{timeout:15000});
}
export async function checkWorkResult(db:DB,taskId:number,details:UptsWorkMeta){
 const files=await db.workProjectFile.findMany({where:{taskId,deletedAt:null,scope:'SHARED'},select:{documentType:true,documentDate:true}});
 return evaluateWorkResult(details,files);
}
export async function completeUptsWork(tx:DB,event:H3Event,a:Actor,t:Prisma.WorkTaskGetPayload<{}>,staff:{id:number}[],approved=false){
 if(!t.uptsContractId||t.deletedAt||t.status==='CANCELLED')return t;
 const before=meta(t.uptsWorkMeta);
 if(before.completedAt||t.status==='DONE'||(t.status==='REVIEW'&&before.completionPolicy?.targetStatus==='REVIEW'&&!approved)||!(await checkWorkResult(tx,t.id,before)).complete)return t;
 const {c,p,canEditWork}=await uptsWorkAccess(tx,t,a);if(!canEditWork&&!approved)fail(403,'Нет права завершить работу.');
 const now=new Date().toISOString();
 const policy=effectiveCompletionPolicy(before);
 if(policy.targetStatus==='REVIEW'&&!approved){
  if(!policy.reviewerId||!staff.some(u=>u.id===policy.reviewerId))fail(400,'Проверяющий недоступен. Обратитесь к администратору.');
  await addObjectMember(tx,p,policy.reviewerId);
  const after=await tx.workTask.update({where:{id:t.id},data:{status:'REVIEW',version:{increment:1},uptsWorkMeta:{...before,startedAt:before.startedAt||now,reviewRequestedAt:now}}});
  await audit(tx,event,a,'WorkTask',t.id,'SUBMIT_REVIEW',after);
  await queueUptsNotice(tx,`review:${t.id}:${after.version}`,a.id,policy.reviewerId,t.id,`Проверьте работу «${t.title}» по объекту «${c.number}». Условия результата выполнены.`);
  return after;
 }
 const after=await tx.workTask.update({where:{id:t.id},data:{status:'DONE' ,version:{increment:1},uptsWorkMeta:{...before,completedAt:now,...(approved?{reviewedAt:now,reviewedBy:a.id}:{})}}});
 await audit(tx,event,a,'WorkTask',t.id,'COMPLETE',after);
 const ordered=await tx.workTask.findMany({where:{uptsContractId:c.id,deletedAt:null},orderBy:{id:'asc'}});
 ordered.sort((x,y)=>(meta(x.uptsWorkMeta).stageNumber||1)-(meta(y.uptsWorkMeta).stageNumber||1)||x.id-y.id);
 const next=ordered.slice(ordered.findIndex(x=>x.id===t.id)+1).find(x=>!['DONE','CANCELLED'].includes(x.status));
 if(next&&next.status==='TODO'){
  let assigneeId=next.assigneeId;
  if(!assigneeId){const fallback=uptsRoleAssignee(c.objectDetails as UptsObjectDetails,meta(next.uptsWorkMeta).responsibleRole);if(fallback&&staff.some(p=>p.id===fallback)){await addObjectMember(tx,p,fallback);assigneeId=fallback;}}
  const nm=meta(next.uptsWorkMeta);
  const started=await tx.workTask.update({where:{id:next.id},data:{assigneeId,status:'IN_PROGRESS',version:{increment:1},uptsWorkMeta:{...nm,startedAt:nm.startedAt||now}}});
  await audit(tx,event,a,'WorkTask',next.id,'START',started);
  await queueUptsNotice(tx,`start:${t.id}:${next.id}`,a.id,assigneeId,next.id,`Предыдущая работа «${t.title}» по объекту «${c.number}» выполнена. Ваша работа «${next.title}» перешла в статус «Выполняется». Приступите к выполнению.`);
 }
 return after;
}
export async function saveUptsWork(event:H3Event,taskId:number,raw:unknown){
 const a=await uptsActor(event),v=parse(z.object({version:id,title:z.string().trim().min(1).max(250),assigneeId:id.nullable(),status:z.enum(['TODO','IN_PROGRESS','REVIEW','DONE']),resultText:z.string().trim().max(5000),startDate:uptsDay.optional(),dueDate:uptsDay.optional(),textValues:z.record(z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),z.string().trim().max(5000)).refine(v=>Object.keys(v).length<=20).optional(),kuvdEntries:z.array(z.object({number:z.string().trim().min(1).max(100),date:uptsDay.refine(v=>!!v,'Укажите дату КУВД')}).strict()).max(30).optional()}).strict(),raw);
 const staff=await uptsPeople(event);
 return prisma.$transaction(async tx=>{await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261019)`;
 const t=await tx.workTask.findFirst({where:{id:taskId,deletedAt:null}});if(!t?.uptsContractId)fail(404,'Работа не найдена.');
 const {c,p,canAssign,canEditWork}=await uptsWorkAccess(tx,t,a);
 if(!canEditWork)fail(403,'Нет права изменять работу.');version(t.version,v.version);
 if(t.assigneeId!==v.assigneeId){if(!canAssign)fail(403,'Исполнителей распределяет руководитель работ объекта.');if(v.assigneeId){if(!staff.some(p=>p.id===v.assigneeId))fail(400,'Исполнитель недоступен.');await addObjectMember(tx,p,v.assigneeId);}}
 if(t.title!==v.title&&!canEditWork)fail(403,'Нет права менять название.');
 const startDate=v.startDate===undefined?t.startDate:v.startDate?new Date(v.startDate+'T00:00:00Z'):null;
 const dueDate=v.dueDate===undefined?t.dueDate:v.dueDate?new Date(v.dueDate+'T00:00:00Z'):null;
 if(startDate&&dueDate&&startDate>dueDate)fail(400,'Дата окончания не может быть раньше даты начала.');
 const before=meta(t.uptsWorkMeta),entries=v.kuvdEntries??before.kuvdEntries??[];
 if(t.status==='REVIEW'&&before.completionPolicy?.targetStatus==='REVIEW')fail(409,'Работа на проверке. Для исправления верните её в работу.');
 const allowed=new Set(effectiveCompletionPolicy(before).requirements.filter(r=>r.field==='textValues').map(r=>r.key));
 if(v.textValues&&Object.keys(v.textValues).some(k=>!allowed.has(k)))fail(400,'Неизвестное поле результата. Обновите карточку.');
 const textValues=v.textValues?Object.fromEntries(Object.entries(v.textValues).filter(([,value])=>value)):before.textValues;
 const nextMeta={...before,resultText:v.resultText,kuvdEntries:entries,...(textValues?{textValues}:{})};
 const result=await checkWorkResult(tx,t.id,nextMeta);
 if(v.status==='DONE'&&!result.complete&&!before.completedAt)fail(400,'Результат работы не достигнут: '+result.checks.filter(r=>!r.done).map(r=>r.label).join('; '));
 // User input never starts/completes/reopens a work. Saved results drive the transition.
 const saved=await tx.workTask.update({where:{id:t.id},data:{title:v.title,assigneeId:v.assigneeId,startDate,dueDate,version:{increment:1},uptsWorkMeta:nextMeta}});
 await audit(tx,event,a,'WorkTask',t.id,'UPDATE',saved);
 const after=await completeUptsWork(tx,event,a,saved,staff);
 if(t.assigneeId!==v.assigneeId)await queueUptsNotice(tx,`assign:${t.id}:${after.version}`,a.id,v.assigneeId,t.id,`Вам назначена работа «${t.title}» по объекту «${c.number}».`);
 return after;},{timeout:15000});
}
export async function removeUptsObject(event:H3Event,contractId:number,raw:unknown){
 const a=await uptsActor(event),v=parse(z.object({version:id}).strict(),raw);
 return prisma.$transaction(async tx=>{await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261019)`;const {c,p}=await objectAccess(tx,contractId,a);if(!managesProject(p,a)||p.archivedAt)fail(403,'Удаление доступно руководителю активного объекта.');version(c.version,v.version);
 const now=new Date();await tx.workTask.updateMany({where:{uptsContractId:c.id,deletedAt:null},data:{deletedAt:now,version:{increment:1}}});await tx.workProjectFile.updateMany({where:{contractId:c.id,deletedAt:null},data:{deletedAt:now,version:{increment:1}}});
 const after=await tx.uptsContract.update({where:{id:c.id},data:{deletedAt:now,version:{increment:1}}});await audit(tx,event,a,'UptsContract',c.id,'DELETE',after);return {ok:true};},{timeout:15000});
}

export async function reviewUptsWork(event:H3Event,taskId:number,raw:unknown){
 const a=await uptsActor(event),v=parse(z.object({version:id,action:z.enum(['APPROVE','RETURN']),comment:z.string().trim().max(2000).default('')}).strict(),raw);
 const staff=await uptsPeople(event);
 return prisma.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261019)`;
  const t=await tx.workTask.findFirst({where:{id:taskId,deletedAt:null}});if(!t?.uptsContractId)fail(404,'Работа не найдена.');
  const {p}=await uptsWorkAccess(tx,t,a),m=meta(t.uptsWorkMeta);
  if(p.archivedAt||['OBSERVER','CURATOR'].includes(projectRole(p,a)||'')||m.completionPolicy?.reviewerId!==a.id||!staff.some(u=>u.id===a.id))fail(403,'Решение принимает назначенный проверяющий активного проекта.');
  version(t.version,v.version);
  if(t.status!=='REVIEW')fail(409,'Работа уже не находится на проверке.');
  if(v.action==='APPROVE'){
   if(!(await checkWorkResult(tx,t.id,m)).complete)fail(400,'Условия больше не выполнены. Верните работу на доработку.');
   const after=await completeUptsWork(tx,event,a,t,staff,true);
   await audit(tx,event,a,'WorkTask',t.id,'APPROVE',{...after,comment:v.comment});
   await queueUptsNotice(tx,`approved:${t.id}:${after.version}`,a.id,t.assigneeId,t.id,`Работа «${t.title}» принята проверяющим.`);
   return after;
  }
  if(!v.comment)fail(400,'Укажите причину возврата.');
  const after=await tx.workTask.update({where:{id:t.id},data:{status:'IN_PROGRESS',version:{increment:1},uptsWorkMeta:{...m,reviewComment:v.comment,reviewRequestedAt:'',reviewedAt:'',reviewedBy:a.id}}});
  await audit(tx,event,a,'WorkTask',t.id,'RETURN',after);
  await queueUptsNotice(tx,`returned:${t.id}:${after.version}`,a.id,t.assigneeId,t.id,`Работа «${t.title}» возвращена: ${v.comment}`);
  return after;
 },{timeout:15000});
}
