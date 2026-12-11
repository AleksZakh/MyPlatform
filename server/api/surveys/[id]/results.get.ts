import { defineEventHandler,getRouterParam } from 'h3';
import { prisma } from '../../../utils/prisma';
import { surveyEndpoint,surveyActor,error,manageable,auditSurvey } from '../../../services/space-surveys';
import { aggregateSurvey,resultsPublished } from '../../../services/space-survey-results';
import { positiveSurveyId } from '../../../../shared/utils/space-surveys';

// An invitation is not a bearer token: check the current account and frozen audience.
export default defineEventHandler(surveyEndpoint('RESULTS_VIEW','GET','/api/surveys/:id/results',async event=>{
 const actor=await surveyActor(event);let id:number;try{id=positiveSurveyId(getRouterParam(event,'id'));}catch{throw error(400,'Некорректный ID.');}
 return prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM space_surveys WHERE id=${id} FOR UPDATE`;
  const row=await tx.spaceSurvey.findUnique({where:{id}});
  if(!row||!resultsPublished(row))throw error(404,'Итоги недоступны или не опубликованы.');
  const member=await tx.spaceSurveyParticipant.findUnique({where:{surveyId_userId:{surveyId:id,userId:actor.user.id}},select:{userId:true}});
  if(!manageable(actor,row)&&!member)throw error(404,'Итоги недоступны или не опубликованы.');
  const report=await aggregateSurvey(tx,row,true);
  if(!report.detailsAvailable)throw error(409,'Итоги не раскрываются: недостаточно ответов.');
  await auditSurvey(tx,manageable(actor,row)?actor:null,id,'RESULTS_VIEW',{},'GET','/api/surveys/:id/results');
  return {id,title:row.title,report};
 },{timeout:30000});
}));
