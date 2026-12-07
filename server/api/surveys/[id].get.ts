import { defineEventHandler,getRouterParam,getQuery } from 'h3';
import { prisma } from '../../utils/prisma';
import { surveyEndpoint,surveyActor,error,manageable,draftOf,cardOf,surveyPhase,auditSurvey } from '../../services/space-surveys';
import { positiveId,type SurveyReceipt } from '../../../shared/utils/space-surveys';
export default defineEventHandler(surveyEndpoint('VIEW','GET','/api/surveys/:id',async event=>{
 const actor=await surveyActor(event);let id:number;try{id=positiveId(getRouterParam(event,'id'));}catch{throw error(400,'Некорректный ID.');}
 const row=await prisma.spaceSurvey.findUnique({where:{id}});if(!row)throw error(404,'Опрос не найден.');
 const owner=manageable(actor,row),phase=surveyPhase(row);
 const member=await prisma.spaceSurveyParticipant.findUnique({where:{surveyId_userId:{surveyId:id,userId:actor.user.id}},select:{submitted:true,receipt:true}});
 if(!owner&&(!member||(!member.submitted&&phase!=='OPEN')||!['PUBLISHED','CLOSED'].includes(row.state)))throw error(404,'Опрос не найден или недоступен.');
 const definition=draftOf(row);
 // Participants see the questionnaire, not its audience configuration or other participants.
 const draft=owner?definition:{...definition,audience:'ALL' as const,departmentIds:[],groupIds:[],notifyLaunch:false,notifyReminder:false,notifyResults:false};
 const personal=!!member?.submitted&&(!owner||getQuery(event).mode==='answer');
 const receipt=personal?(member!.receipt as SurveyReceipt|null):null;
 await auditSurvey(prisma,owner&&!personal?actor:null,id,personal?'RECEIPT':'VIEW',{},'GET','/api/surveys/:id');
 return {...cardOf(row,actor),...(owner?{}:{audience:'ALL' as const,audienceCount:0,resultsShared:false}),draft,revision:owner?row.revision:0,submitted:member?.submitted??false,receipt,canRespond:!!member&&phase==='OPEN'&&!member.submitted};
}));
