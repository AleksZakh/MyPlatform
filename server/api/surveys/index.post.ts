import { defineEventHandler,readBody } from 'h3';
import { Prisma } from '@prisma/client';
import { prisma } from '../../utils/prisma';
import { surveyEndpoint,surveyActor,requireSurveyWrite,error,manageable,canEditSurveyTemplate,cardOf,draftOf,audienceSnapshot,auditSurvey,surveyPhase,PUBLICATION_KEY } from '../../services/space-surveys';
import { RESULTS_CHAT,RESULTS_EMAIL } from '../../services/space-survey-results';
import { parseDraft,positiveSurveyId,validateLaunch, type SurveyDraft } from '../../../shared/utils/space-surveys';
export default defineEventHandler(surveyEndpoint('SAVE','POST','/api/surveys',async event=>{
 const actor=await surveyActor(event);requireSurveyWrite(event);
 const raw=await readBody(event);
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw error(400,'Некорректный запрос.');
 const action=raw.action;
 if(!['save','template','launch','close'].includes(action))throw error(400,'Неизвестная операция.');
 let id:number|null=null,revision:number|null=null;
 try{if(raw.id!==undefined&&raw.id!==null){id=positiveSurveyId(raw.id);revision=positiveSurveyId(raw.revision);}}catch{throw error(400,'Некорректная версия.');}
 const existing=id?await prisma.spaceSurvey.findUnique({where:{id}}):null;
 if(id&&!existing)throw error(404,'Опрос не найден.');
 const shared=!!existing&&!manageable(actor,existing)&&action==='save'&&await canEditSurveyTemplate(actor,existing);
 if(existing&&!manageable(actor,existing)&&!shared)throw error(404,'Опрос не найден.');
 if(existing&&existing.revision!==revision)throw error(409,'Опрос изменился. Обновите страницу.');
 if(action==='close'){
  if(!existing||existing.state!=='PUBLISHED'||surveyPhase(existing)==='CLOSED')throw error(409,'Опрос не запущен или завершён.');
  return prisma.$transaction(async tx=>{
   const now=new Date();
   const changed=await tx.spaceSurvey.updateMany({where:{id:existing.id,revision:existing.revision,state:'PUBLISHED'},data:{state:'CLOSED',endAt:now,revision:{increment:1}}});
   if(!changed.count)throw error(409,'Опрос изменился.');
   await tx.spaceSurveyMail.updateMany({where:{surveyId:existing.id,state:'PENDING',kind:{in:['INVITE','REMINDER','CHAT_INVITE']}},data:{state:'SKIPPED',changedAt:now}});
   await tx.spaceSurveyMail.updateMany({where:{surveyId:existing.id,state:'PENDING',kind:{in:['RESULT',RESULTS_CHAT,RESULTS_EMAIL]}},data:{availableAt:now}});
   await auditSurvey(tx,actor,existing.id,'CLOSE',{title:existing.title});
   const row=await tx.spaceSurvey.findUniqueOrThrow({where:{id:existing.id}});return {...cardOf(row,actor),draft:draftOf(row),revision:row.revision};
  });
 }
 if(existing&&!['DRAFT','TEMPLATE'].includes(existing.state))throw error(409,'Опубликованные вопросы и аудитория неизменяемы. Создайте копию.');
 let d:SurveyDraft;let start:Date|null=null,end:Date|null=null;
 try{d=parseDraft(raw.draft);start=d.startAt?new Date(d.startAt):null;end=d.endAt?new Date(d.endAt):null;if(action==='launch'){const times=validateLaunch(d);start=times.start;end=times.end;}}catch(e){throw error(400,e instanceof Error?e.message:'Некорректный опрос.');}
 // Editors may change only questionnaire content, never the owner's audience or mailing settings.
 if(shared&&existing){const original=draftOf(existing);d={...original,title:d.title,description:d.description,questions:d.questions};start=existing.startAt;end=existing.endAt;}
 if(!shared&&!actor.isSystemAdmin&&(d.notifyLaunch||d.notifyReminder||d.notifyResults))throw error(403,'Автоматические почтовые рассылки требуют прав системного администратора.');
 if(action==='launch'&&raw.confirm!==true)throw error(400,'Подтвердите запуск.');
 if(action==='launch'&&existing?.state==='TEMPLATE')throw error(400,'Создайте черновик из шаблона.');
 const publishResults=action==='launch'&&raw.publishResults===true;
 if(raw.publishResults!==undefined&&typeof raw.publishResults!=='boolean')throw error(400,'Некорректная настройка публикации.');
 if(publishResults&&['EXTERNAL','EXTERNAL_GROUP'].includes(d.audience))throw error(400,'Автоматическая публикация доступна только для внутренней аудитории.');
 const members=action==='launch'?await audienceSnapshot(event,d):[];
 if(action==='launch'&&!members.length)throw error(400,'Аудитория пуста.');
 const state=action==='launch'?'PUBLISHED':action==='template'||existing?.state==='TEMPLATE'?'TEMPLATE':'DRAFT';
 // Freeze questions and audience before the first response. Optimistic revision guards multiple editors.
 const cleanDraft={...d} as Record<string,unknown>;delete cleanDraft[PUBLICATION_KEY];
 const definition={...cleanDraft,...(publishResults?{[PUBLICATION_KEY]:true}:{}),startAt:start?.toISOString()??null,endAt:end?.toISOString()??null} as unknown as Prisma.InputJsonValue;
 try{return await prisma.$transaction(async tx=>{
  if(shared&&existing){
   // Grant changes and edits serialize on the parent row. Re-read permission inside the write transaction.
   await tx.$queryRaw`SELECT id FROM space_surveys WHERE id=${existing.id} FOR UPDATE`;
   const current=await tx.spaceSurvey.findUnique({where:{id:existing.id}});
   if(!current||!await canEditSurveyTemplate(actor,current,tx))throw error(404,'Доступ к шаблону отозван.');
   if(current.revision!==revision)throw error(409,'Шаблон изменился. Обновите страницу.');
  }
  if(action==='launch'){
   const count=await tx.spaceSurvey.count({where:{ownerId:actor.user.id,launchedAt:{gte:new Date(Date.now()-86400000)}}});
   if(count>=3&&!actor.isSystemAdmin)throw error(429,'Не более трёх запусков опросов в сутки.');
  }
  const data={title:d.title,description:d.description,definition,state,startAt:start,endAt:end,...(action==='launch'?{launchedAt:new Date(),audienceCount:members.length}:{})};
  let surveyId:number;
  if(existing){const changed=await tx.spaceSurvey.updateMany({where:{id:existing.id,revision:existing.revision,state:{in:['DRAFT','TEMPLATE']}},data:{...data,revision:{increment:1}}});if(!changed.count)throw error(409,'Опрос изменился.');surveyId=existing.id;}
  else{const row=await tx.spaceSurvey.create({data:{...data,ownerId:actor.user.id},select:{id:true}});surveyId=row.id;}
  if(action==='launch'&&start&&end){
   await tx.spaceSurveyParticipant.createMany({data:members.map(userId=>({surveyId,userId}))});
   const schedule=[{kind:'CHAT_INVITE',availableAt:start},...(d.notifyLaunch?[{kind:'INVITE',availableAt:start}]:[]),...(d.notifyReminder?[{kind:'REMINDER',availableAt:new Date(start.getTime()+Math.floor((end.getTime()-start.getTime())/2))}]:[]),...(d.notifyResults&&!publishResults?[{kind:'RESULT',availableAt:end}]:[]),...(publishResults?[{kind:RESULTS_CHAT,availableAt:end},...(actor.isSystemAdmin?[{kind:RESULTS_EMAIL,availableAt:end}]:[])]:[])];
   if(schedule.length)await tx.spaceSurveyMail.createMany({data:members.flatMap(userId=>schedule.map(item=>({surveyId,userId,...item})))});
  }
  await auditSurvey(tx,actor,surveyId,shared?'TEMPLATE_EDIT':action==='launch'?'LAUNCH':action==='template'?'TEMPLATE':existing?'UPDATE':'CREATE',{title:d.title,state,audience:d.audience,audienceCount:members.length,publishResults,departmentIds:d.departmentIds,groupIds:d.groupIds});
  const row=await tx.spaceSurvey.findUniqueOrThrow({where:{id:surveyId}});return {...cardOf(row,actor),canEditTemplate:shared,draft:draftOf(row),revision:row.revision};
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:30000});}catch(e){if((e as {code?:string})?.code==='P2034')throw error(409,'Конкурирующее изменение. Обновите данные.');throw e;}
}));
