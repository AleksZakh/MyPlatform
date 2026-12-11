import { defineEventHandler,getRouterParam,readBody } from 'h3';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../../utils/prisma';
import { surveyEndpoint,surveyActor,requireSurveyWrite,error,manageable,surveyPhase,draftOf,auditSurvey,PUBLICATION_KEY } from '../../../services/space-surveys';
import { RESULTS_CHAT,RESULTS_EMAIL,resultsOptIn } from '../../../services/space-survey-results';
import { positiveSurveyId,MIN_REPORT } from '../../../../shared/utils/space-surveys';

// Explicit publication for existing completed runs. No historical mass send on install.
export default defineEventHandler(surveyEndpoint('RESULTS_PUBLISH','POST','/api/surveys/:id/results',async event=>{
 const actor=await surveyActor(event);requireSurveyWrite(event);
 let id:number;try{id=positiveSurveyId(getRouterParam(event,'id'));}catch{throw error(400,'Некорректный ID.');}
 const raw=await readBody(event);
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).sort().join(',')!=='channel,confirm'||raw.confirm!==true||!['chat','email'].includes(raw.channel))throw error(400,'Подтвердите публикацию и канал уведомлений.');
 if(raw.channel==='email'&&!actor.isSystemAdmin)throw error(403,'Почтовая рассылка требует прав системного администратора.');
 const kind=raw.channel==='chat'?RESULTS_CHAT:RESULTS_EMAIL;
 return prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM space_surveys WHERE id=${id} FOR UPDATE`;
  const row=await tx.spaceSurvey.findUnique({where:{id}});
  if(!row||!manageable(actor,row))throw error(404,'Опрос недоступен.');
  if(!['PUBLISHED','CLOSED'].includes(row.state)||surveyPhase(row)!=='CLOSED')throw error(409,'Опрос ещё не завершён.');
  if(['EXTERNAL','EXTERNAL_GROUP'].includes(draftOf(row).audience))throw error(409,'Публикация итогов доступна только для внутренней аудитории.');
  if(await tx.spaceSurveyResponse.count({where:{surveyId:id}})<MIN_REPORT)throw error(409,'Недостаточно ответов для публикации.');
  // All invited internal employees, not only respondents: delivery must not reveal who answered.
  const members=await tx.spaceSurveyParticipant.findMany({where:{surveyId:id},select:{userId:true},take:5001});
  if(members.length>5000)throw error(409,'Аудитория превышает допустимый размер.');
  const users=await tx.user.findMany({where:{id:{in:members.map(m=>m.userId)},authType:'DOMAIN',deletedAt:null,status:{in:['ACTIVE','PENDING_ACTIVATION']}},select:{id:true}});
  if(!users.length)throw error(409,'Нет доступных внутренних получателей.');
  if(!resultsOptIn(row))await tx.spaceSurvey.update({where:{id},data:{definition:{...row.definition as Prisma.JsonObject,[PUBLICATION_KEY]:true},revision:{increment:1}}});
  const result=await tx.spaceSurveyMail.createMany({data:users.map(u=>({surveyId:id,userId:u.id,kind,availableAt:new Date()})),skipDuplicates:true});
  const counts={queued:result.count,existing:users.length-result.count};
  await auditSurvey(tx,actor,id,'RESULTS_PUBLISH',{kind,...counts},'POST','/api/surveys/:id/results');
  return counts;
 },{timeout:30000});
}));
