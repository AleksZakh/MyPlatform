import { createError, getHeader, setHeader, type H3Event } from 'h3';
import { Prisma } from '@prisma/client';
import { prisma } from '../utils/prisma';
import { getAccessActor } from './access-control.service';
import { accessSubject } from './access-subject';
import { directoryGroupUserIds } from './domain-group-directory.service';
import { parseDraft, type SurveyDraft, type SurveyCard } from '../../shared/utils/space-surveys';
export const error=(statusCode:number,message:string)=>createError({statusCode,message});
export async function surveyActor(event:H3Event,allowExternalParticipant=false){
 setHeader(event,'Cache-Control','private, no-store');
 if(event.context.externalSessionRevoked||accessSubject(event)!==undefined)throw error(401,'Требуется вход в Space.');
 const actor=await getAccessActor(event);
 if((actor.user.authType!=='DOMAIN'&&!(allowExternalParticipant&&actor.user.authType==='EXTERNAL'))||!await prisma.user.findFirst({where:{id:actor.user.id,deletedAt:null,status:'ACTIVE'},select:{id:true}}))throw error(403,'Центр опросов доступен сотрудникам компании.');
 return actor;
}
export type SurveyActor=Awaited<ReturnType<typeof surveyActor>>;
export const requireSurveyWrite=(event:H3Event)=>{if(getHeader(event,'x-space-survey')!=='1')throw error(403,'Недопустимый запрос.');};
export const employeeWhere={authType:'DOMAIN',status:{in:['ACTIVE','PENDING_ACTIVATION']},deletedAt:null} satisfies Prisma.UserWhereInput;
export const manageable=(actor:SurveyActor,row:{ownerId:number|null;state?:string})=>actor.user.authType==='DOMAIN'&&actor.user.id===row.ownerId&&row.state!=='DELETED';
/** Collaboration never grants ownership or access to a published run. */
export async function canEditSurveyTemplate(actor:SurveyActor,row:{id:number;ownerId:number|null;state:string},db:Prisma.TransactionClient=prisma):Promise<boolean>{
 if(actor.user.authType!=='DOMAIN'||row.state!=='TEMPLATE'||row.ownerId===null||manageable(actor,row))return false;
 return !!await db.spaceSurveyTemplateEditor.findUnique({where:{surveyId_userId:{surveyId:row.id,userId:actor.user.id}},select:{userId:true}});
}
export function surveyPhase(row:{state:string;startAt:Date|null;endAt:Date|null},now=new Date()):string{
 if(row.state!=='PUBLISHED')return row.state;
 if(row.endAt&&row.endAt<=now)return 'CLOSED';
 return row.startAt&&row.startAt>now?'SCHEDULED':'OPEN';
}
export const PUBLICATION_KEY='__spaceResultsPublished';
export function draftOf(row:{definition:Prisma.JsonValue;startAt:Date|null;endAt:Date|null}):SurveyDraft{
 const definition={...row.definition as Record<string,unknown>};delete definition[PUBLICATION_KEY];
 return parseDraft({...definition,startAt:row.startAt?.toISOString()??null,endAt:row.endAt?.toISOString()??null});
}
export function cardOf(row:{id:number;ownerId:number|null;title:string;description:string;definition:Prisma.JsonValue;state:string;startAt:Date|null;endAt:Date|null;audienceCount:number;owner?:{fullName:string|null;login:string|null;deletedAt:Date|null}|null},actor:SurveyActor):SurveyCard{
 const draft=draftOf(row);return {id:row.id,title:row.title,description:row.description,...(row.owner!==undefined?{authorName:row.owner?.deletedAt?'Автор недоступен':row.owner?.fullName?.trim()||row.owner?.login?.trim()||'Автор не указан'}:{}),state:row.state==='DELETED'?'CLOSED':surveyPhase(row),startAt:row.startAt?.toISOString()??null,endAt:row.endAt?.toISOString()??null,audience:draft.audience,audienceCount:row.audienceCount,resultsShared:manageable(actor,row)&&draft.notifyResults,canManage:manageable(actor,row)};
}
export async function audienceSnapshot(event:H3Event,d:SurveyDraft):Promise<number[]>{
 const external=d.audience==='EXTERNAL'||d.audience==='EXTERNAL_GROUP';
 let where:Prisma.UserWhereInput=external?{authType:'EXTERNAL',status:'ACTIVE',deletedAt:null}:employeeWhere;
 if(d.audience==='DEPARTMENT'){
  if(await prisma.department.count({where:{id:{in:d.departmentIds},isActive:true}})!==d.departmentIds.length)throw error(400,'Подразделение отсутствует или отключено.');
  where={...where,departmentId:{in:d.departmentIds},department:{isActive:true}};
 }
 if(d.audience==='SPACE_GROUP'||d.audience==='EXTERNAL_GROUP'){
  const groups=await prisma.spaceGroup.findMany({where:{id:{in:d.groupIds},isActive:true},select:{id:true,users:{select:{userId:true}},domainGroups:{where:{domainGroup:{isActive:true}},select:{domainGroup:{select:{directoryObjectId:true}}}}}});
  if(groups.length!==d.groupIds.length)throw error(400,'Группа отсутствует или отключена.');
  const direct=[...new Set(groups.flatMap(g=>g.users.map(u=>u.userId)))];
  const domainGroups=external?[]:[...new Set(groups.flatMap(g=>g.domainGroups.map(x=>x.domainGroup.directoryObjectId)))];
  // Use existing AD group expansion, once per distinct linked group, not once per employee.
  // Fail closed on directory error: do not publish a partially resolved audience.
  if(domainGroups.length>30)throw error(400,'Выберите меньше групп AD за один запуск.');
  const directoryIds=new Set<string>();
  for(const gid of domainGroups){for(const id of await directoryGroupUserIds(event,gid))directoryIds.add(id);}
  where=external?{...where,id:{in:direct}}:{...where,OR:[{id:{in:direct}},{directoryObjectId:{in:[...directoryIds]}}]};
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
const auditLabels:Record<string,string>={CREATE:'Создание опроса',UPDATE:'Изменение опроса',TEMPLATE:'Сохранение шаблона',LAUNCH:'Запуск опроса',CLOSE:'Завершение опроса',DELETE:'Удаление завершённого опроса из списка',LIST:'Открытие списка опросов',VIEW:'Открытие опроса',SUBMIT:'Приём ответа',RECEIPT:'Просмотр личных ответов',REPORT:'Просмотр отчёта',EXPORT:'Экспорт отчёта',LINK:'Запрос ссылки на опрос',PREVIEW:'Предпросмотр сохранённого опроса',MAIL:'Обработка почтового уведомления',TEMPLATE_SHARE:'Изменение доступа к шаблону',TEMPLATE_EDIT:'Редактирование общего шаблона',TEMPLATE_OPEN:'Открытие общего шаблона',TEMPLATE_ACCESS:'Просмотр редакторов шаблона',TEMPLATE_PREPARE:'Создание черновика опроса из шаблона',TEMPLATE_DELETE:'Удаление шаблона',CHAT_INVITE:'Обработка приглашения в мессенджер',INVITATIONS:'Добавление недостающих приглашений',RESULTS_PUBLISH:'Публикация итогов и постановка уведомлений в очередь',RESULTS_VIEW:'Просмотр опубликованных итогов',CHAT_RESULT:'Уведомление об итогах в мессенджере'};
/** Never put submitted answers, comments, receipts or respondent identifiers into survey audit entries. */
export async function auditSurvey(tx:Prisma.TransactionClient,actor:SurveyActor|null,id:number|null,action:string,meta:Prisma.InputJsonObject,method='POST',route='/api/surveys'){
 await tx.auditLog.create({data:{entityType:'SpaceSurvey',entityId:id,category:'SYSTEM',result:'SUCCESS',resourceKey:'surveys',action,actorUserId:actor?.user.id??null,actorLogin:actor?.user.login??null,actorAuthType:actor?.user.authType??null,actorEmail:actor?(actor.user.email||actor.user.login||`user:${actor.user.id}`):'Space Surveys',route,method,note:'Space Surveys: '+(auditLabels[action]||action),afterData:meta}});
}

/** Log rejected API operations without request bodies, identity or supplied answers. */
export function surveyEndpoint<T>(action:string,method:string,route:string,handler:(event:H3Event)=>Promise<T>){
 return async(event:H3Event):Promise<T>=>{
  try{return await handler(event);}catch(cause){
   const status=Number((cause as {statusCode?:number})?.statusCode)||500;
   try{await prisma.auditLog.create({data:{entityType:'SpaceSurvey',category:'SYSTEM',result:[401,403,404].includes(status)?'DENIED':'ERROR',resourceKey:'surveys',action,actorEmail:'Space Surveys',route,method,note:'Space Surveys: операция отклонена',afterData:{status}}});}catch{console.warn('[Space Surveys] Failed to record rejected operation.');}
   throw cause;
  }
 };
}
