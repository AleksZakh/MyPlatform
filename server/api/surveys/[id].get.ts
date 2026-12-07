import { defineEventHandler,getRouterParam,getQuery } from 'h3';
import { prisma } from '../../utils/prisma';
import { surveyEndpoint,surveyActor,error,manageable,canEditSurveyTemplate,draftOf,cardOf,surveyPhase,auditSurvey } from '../../services/space-surveys';
import { positiveSurveyId,type SurveyReceipt } from '../../../shared/utils/space-surveys';
export default defineEventHandler(surveyEndpoint('VIEW','GET','/api/surveys/:id',async event=>{
 const actor=await surveyActor(event,true);let id:number;try{id=positiveSurveyId(getRouterParam(event,'id'));}catch{throw error(400,'Некорректный ID.');}
 const row=await prisma.spaceSurvey.findUnique({where:{id},include:{owner:{select:{fullName:true,login:true,deletedAt:true}}}});if(!row)throw error(404,'Опрос не найден.');
 const owner=manageable(actor,row),phase=surveyPhase(row);
 const shared=await canEditSurveyTemplate(actor,row);
 if(shared&&getQuery(event).mode==='answer')throw error(404,'Шаблон доступен только для редактирования.');
 const member=await prisma.spaceSurveyParticipant.findUnique({where:{surveyId_userId:{surveyId:id,userId:actor.user.id}},select:{submitted:true,receipt:true}});
 if(!owner&&!shared&&(!member||(!member.submitted&&phase!=='OPEN')||!['PUBLISHED','CLOSED','DELETED'].includes(row.state)))throw error(404,'Опрос не найден или недоступен.');
 const definition=draftOf(row);
 // Participants see the questionnaire, not its audience configuration or other participants.
 const draft=owner||shared?definition:{...definition,audience:'ALL' as const,departmentIds:[],groupIds:[],notifyLaunch:false,notifyReminder:false,notifyResults:false};
 const personal=!!member?.submitted&&(!owner||getQuery(event).mode==='answer');
 const receipt=personal?(member!.receipt as SurveyReceipt|null):null;
 await auditSurvey(prisma,(owner&&!personal)||shared?actor:null,id,shared?'TEMPLATE_OPEN':personal?'RECEIPT':'VIEW',{},'GET','/api/surveys/:id');
 return {...cardOf(row,actor),...(owner?{}:{audience:'ALL' as const,audienceCount:0,resultsShared:false}),draft,canEditTemplate:shared,revision:owner||shared?row.revision:0,submitted:member?.submitted??false,receipt,canRespond:!!member&&phase==='OPEN'&&!member.submitted};
}));
