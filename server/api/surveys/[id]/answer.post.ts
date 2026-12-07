import { defineEventHandler,getRouterParam,readBody } from 'h3';
import { randomUUID } from 'node:crypto';
import { prisma } from '../../../utils/prisma';
import { surveyEndpoint,surveyActor,requireSurveyWrite,error,draftOf,surveyPhase,auditSurvey } from '../../../services/space-surveys';
import { parseAnswers,parseComments,positiveSurveyId } from '../../../../shared/utils/space-surveys';
export default defineEventHandler(surveyEndpoint('SUBMIT','POST','/api/surveys/:id/answer',async event=>{
 const actor=await surveyActor(event,true);requireSurveyWrite(event);
 let id:number;try{id=positiveSurveyId(getRouterParam(event,'id'));}catch{throw error(400,'Некорректный ID.');}
 const raw=await readBody(event);
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||JSON.stringify(raw).length>110000||Object.keys(raw).some(k=>k!=='answers'&&k!=='comments'))throw error(400,'Слишком большой ответ.');
 // The reporting row has no user identifier or timestamp. A private receipt lives
 // only in the participant ledger; audit records no answers or respondent ID.
 return prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM space_surveys WHERE id=${id} FOR SHARE`;
  const row=await tx.spaceSurvey.findUnique({where:{id}});
  if(!row||surveyPhase(row)!=='OPEN')throw error(409,'Приём ответов закрыт.');
  let answers,comments;try{const questions=draftOf(row).questions;answers=parseAnswers(questions,raw.answers);comments=parseComments(questions,answers,raw.comments);}catch(e){throw error(400,e instanceof Error?e.message:'Проверьте ответы.');}
  if(JSON.stringify(answers).length>16000)throw error(400,'Общий объём ответов превышает 16 000 символов.');
  const changed=await tx.spaceSurveyParticipant.updateMany({where:{surveyId:id,userId:actor.user.id,submitted:false},data:{submitted:true,receipt:{answers:{...answers},comments:{...comments}}}});
  if(!changed.count)throw error(409,'Опрос недоступен или уже пройден.');
  await tx.spaceSurveyResponse.create({data:{id:randomUUID(),surveyId:id,answers:{...answers},comments:{...comments}}});
  await auditSurvey(tx,null,id,'SUBMIT',{},'POST','/api/surveys/:id/answer');
  return {accepted:true};
 });
}));
