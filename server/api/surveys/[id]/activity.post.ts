import { defineEventHandler,getRouterParam,readBody } from 'h3';
import { prisma } from '../../../utils/prisma';
import { surveyEndpoint,surveyActor,requireSurveyWrite,error,manageable,canEditSurveyTemplate,auditSurvey } from '../../../services/space-surveys';
import { positiveSurveyId } from '../../../../shared/utils/space-surveys';
export default defineEventHandler(surveyEndpoint('ACTIVITY','POST','/api/surveys/:id/activity',async event=>{
 const actor=await surveyActor(event);requireSurveyWrite(event);
 let id:number;try{id=positiveSurveyId(getRouterParam(event,'id'));}catch{throw error(400,'Некорректный ID.');}
 const body=await readBody(event);const action=body?.action;
 if(action!=='LINK'&&action!=='PREVIEW')throw error(400,'Неизвестная операция.');
 const row=await prisma.spaceSurvey.findUnique({where:{id},select:{id:true,ownerId:true,state:true}});
 if(!row||(!manageable(actor,row)&&!(action==='PREVIEW'&&await canEditSurveyTemplate(actor,row))))throw error(404,'Опрос не найден.');
 if(action==='LINK'&&!['PUBLISHED','CLOSED'].includes(row.state))throw error(409,'Опрос ещё не запущен.');
 await auditSurvey(prisma,actor,id,action,{},'POST','/api/surveys/:id/activity');
 return {accepted:true};
}));
