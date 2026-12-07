import { createError, getHeader, setHeader, type H3Event } from 'h3';
import { Prisma } from '@prisma/client';
import { prisma } from '../utils/prisma';
import { getAccessActor } from './access-control.service';
import { accessSubject } from './access-subject';
import { directoryGroupUserIds } from './domain-group-directory.service';
import { parseDraft, type SurveyDraft, type SurveyCard } from '../../shared/utils/space-surveys';
export const error=(statusCode:number,message:string)=>createError({statusCode,message});
export async function surveyActor(event:H3Event){
 setHeader(event,'Cache-Control','private, no-store');
 if(event.context.externalSessionRevoked||accessSubject(event)!==undefined)throw error(401,'Требуется вход в Space.');
 const actor=await getAccessActor(event);
 if(actor.user.authType!=='DOMAIN'||!await prisma.user.findFirst({where:{id:actor.user.id,deletedAt:null,status:'ACTIVE'},select:{id:true}}))throw error(403,'Центр опросов доступен сотрудникам компании.');
 return actor;
}
export type SurveyActor=Awaited<ReturnType<typeof surveyActor>>;
export const requireSurveyWrite=(event:H3Event)=>{if(getHeader(event,'x-space-survey')!=='1')throw error(403,'Недопустимый запрос.');};
export const employeeWhere={authType:'DOMAIN',status:{in:['ACTIVE','PENDING_ACTIVATION']},deletedAt:null} satisfies Prisma.UserWhereInput;
export const manageable=(actor:SurveyActor,row:{ownerId:number|null})=>actor.isSystemAdmin||actor.user.id===row.ownerId;
export function surveyPhase(row:{state:string;startAt:Date|null;endAt:Date|null},now=new Date()):string{
 if(row.state!=='PUBLISHED')return row.state;
 if(row.endAt&&row.endAt<=now)return 'CLOSED';
 return row.startAt&&row.startAt>now?'SCHEDULED':'OPEN';
}
export function draftOf(row:{definition:Prisma.JsonValue;startAt:Date|null;endAt:Date|null}):SurveyDraft{
 return parseDraft({...row.definition as object,startAt:row.startAt?.toISOString()??null,endAt:row.endAt?.toISOString()??null});
}
export function cardOf(row:{id:number;ownerId:number|null;title:string;description:string;definition:Prisma.JsonValue;state:string;startAt:Date|null;endAt:Date|null;audienceCount:number},actor:SurveyActor):SurveyCard{
 const draft=draftOf(row);return {id:row.id,title:row.title,description:row.description,state:surveyPhase(row),startAt:row.startAt?.toISOString()??null,endAt:row.endAt?.toISOString()??null,audience:draft.audience,audienceCount:row.audienceCount,resultsShared:draft.notifyResults,canManage:manageable(actor,row)};
}
export async function audienceSnapshot(event:H3Event,d:SurveyDraft):Promise<number[]>{
 let where:Prisma.UserWhereInput=employeeWhere;
 if(d.audience==='DEPARTMENT'){
  if(await prisma.department.count({where:{id:{in:d.departmentIds},isActive:true}})!==d.departmentIds.length)throw error(400,'Подразделение отсутствует или отключено.');
  where={...where,departmentId:{in:d.departmentIds},department:{isActive:true}};
 }
 if(d.audience==='SPACE_GROUP'){
  const groups=await prisma.spaceGroup.findMany({where:{id:{in:d.groupIds},isActive:true},select:{id:true,users:{select:{userId:true}},domainGroups:{where:{domainGroup:{isActive:true}},select:{domainGroup:{select:{directoryObjectId:true}}}}}});
  if(groups.length!==d.groupIds.length)throw error(400,'Группа отсутствует или отключена.');
  const direct=[...new Set(groups.flatMap(g=>g.users.map(u=>u.userId)))];
  const domainGroups=[...new Set(groups.flatMap(g=>g.domainGroups.map(x=>x.domainGroup.directoryObjectId)))];
  // Use existing AD group expansion, once per distinct linked group, not once per employee.
  // Fail closed on directory error: do not publish a partially resolved audience.
  if(domainGroups.length>30)throw error(400,'Выберите меньше групп AD за один запуск.');
  const directoryIds=new Set<string>();
  for(const gid of domainGroups){for(const id of await directoryGroupUserIds(event,gid))directoryIds.add(id);}
  where={...where,OR:[{id:{in:direct}},{directoryObjectId:{in:[...directoryIds]}}]};
 }
 if(d.audience==='USERS'||d.audience==='NON_USERS'){
  if(process.env.SPACE_STATISTICS_ENABLED==='0')throw error(409,'Статистика Space отключена. Выберите другую аудиторию.');
  const cutoff=new Date(Date.now()-30*86400000);
  const recent=await prisma.usageEvent.groupBy({by:['actorId'],where:{occurredAt:{gte:cutoff},kind:{in:['LOGIN','PAGE','CLICK','DOCUMENT','VIDEO','VIDEO_PLAY','MESSAGE']}}});
  const active=recent.map(r=>r.actorId);
  // No inference of never having logged in: this is explicitly the recorded 30-day segment.
  where={...where,id:d.audience==='USERS'?{in:active}:{notIn:active}};
 }
 const rows=await prisma.user.findMany({where,select:{id:true},orderBy:{id:'asc'},take:5001});
 if(rows.length>5000)throw error(400,'Аудитория больше 5000 сотрудников. Разделите опрос на несколько запусков.');
 return rows.map(r=>r.id);
}
export async function auditSurvey(tx:Prisma.TransactionClient,actor:SurveyActor,id:number,action:string,meta:Prisma.InputJsonObject){
 await tx.auditLog.create({data:{entityType:'SpaceSurvey',entityId:id,category:'SYSTEM',result:'SUCCESS',resourceKey:'surveys',action,actorUserId:actor.user.id,actorLogin:actor.user.login,actorAuthType:actor.user.authType,actorEmail:actor.user.email||actor.user.login||`user:${actor.user.id}`,route:'/api/surveys',method:'POST',note:'Space Surveys: '+action,afterData:meta}});
}
