import { defineEventHandler,getRouterParam,readBody } from 'h3';
import { randomUUID } from 'node:crypto';
import { prisma } from '../../../utils/prisma';
import { surveyActor,requireSurveyWrite,error,draftOf,surveyPhase } from '../../../services/space-surveys';
import { parseAnswers,positiveId } from '../../../../shared/utils/space-surveys';
export default defineEventHandler(async event=>{
 const actor=await surveyActor(event);requireSurveyWrite(event);
 let id:number;try{id=positiveId(getRouterParam(event,'id'));}catch{throw error(400,'Некорректный ID.');}
 const raw=await readBody(event);
 if(!raw||JSON.stringify(raw).length>24000)throw error(400,'Слишком большой ответ.');
 // No per-user response identifier, timestamp, IP or answer audit. The ledger and
 // anonymous insert are in the same transaction: parallel requests cannot vote twice.
 return prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM space_surveys WHERE id=${id} FOR SHARE`;
  const row=await tx.spaceSurvey.findUnique({where:{id}});
  if(!row||surveyPhase(row)!=='OPEN')throw error(409,'Приём ответов закрыт.');
  let answers;try{answers=parseAnswers(draftOf(row).questions,raw.answers);}catch(e){throw error(400,e instanceof Error?e.message:'Проверьте ответы.');}
  if(JSON.stringify(answers).length>16000)throw error(400,'Общий объём ответов превышает 16 000 символов.');
  const changed=await tx.spaceSurveyParticipant.updateMany({where:{surveyId:id,userId:actor.user.id,submitted:false},data:{submitted:true}});
  if(!changed.count)throw error(409,'Опрос недоступен или уже пройден.');
  await tx.spaceSurveyResponse.create({data:{id:randomUUID(),surveyId:id,answers:{...answers}}});
  return {accepted:true};
 });
});
