import { defineEventHandler,getRouterParam } from 'h3';
import { prisma } from '../../utils/prisma';
import { surveyActor,error,manageable,draftOf,cardOf,surveyPhase } from '../../services/space-surveys';
import { positiveId } from '../../../shared/utils/space-surveys';
export default defineEventHandler(async event=>{
 const actor=await surveyActor(event);let id:number;try{id=positiveId(getRouterParam(event,'id'));}catch{throw error(400,'Некорректный ID.');}
 const row=await prisma.spaceSurvey.findUnique({where:{id}});if(!row)throw error(404,'Опрос не найден.');
 const member=await prisma.spaceSurveyParticipant.findUnique({where:{surveyId_userId:{surveyId:id,userId:actor.user.id}},select:{submitted:true}});
 if(!manageable(actor,row)&&(!member||!['OPEN','CLOSED'].includes(surveyPhase(row))||!['PUBLISHED','CLOSED'].includes(row.state)))throw error(404,'Опрос не найден или недоступен.');
 return {...cardOf(row,actor),draft:draftOf(row),revision:row.revision,submitted:member?.submitted??false,canRespond:!!member&&surveyPhase(row)==='OPEN'&&!member.submitted};
});
