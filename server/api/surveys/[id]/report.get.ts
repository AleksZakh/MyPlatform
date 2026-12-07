import { defineEventHandler,getRouterParam,getQuery } from 'h3';
import { prisma } from '../../../utils/prisma';
import { surveyEndpoint,surveyActor,error,manageable,draftOf,surveyPhase,auditSurvey } from '../../../services/space-surveys';
import { aggregateAnswers,positiveSurveyId,MIN_REPORT,type Answers,type Comments,type SurveyReport } from '../../../../shared/utils/space-surveys';
export default defineEventHandler(surveyEndpoint('REPORT','GET','/api/surveys/:id/report',async event=>{
 const actor=await surveyActor(event);let id:number;try{id=positiveSurveyId(getRouterParam(event,'id'));}catch{throw error(400,'Некорректный ID.');}
 const row=await prisma.spaceSurvey.findUnique({where:{id}});if(!row)throw error(404,'Опрос не найден.');
 const owner=manageable(actor,row);if(!owner||!['PUBLISHED','CLOSED'].includes(row.state))throw error(404,'Отчёт недоступен.');
 const closed=surveyPhase(row)==='CLOSED',draft=draftOf(row);
 const exporting=getQuery(event).export==='1';
 return prisma.$transaction(async tx=>{
 if(closed)await tx.$queryRaw`SELECT id FROM space_surveys WHERE id=${id} FOR UPDATE`;
 const completed=await tx.spaceSurveyResponse.count({where:{surveyId:id}}),detailsAvailable=closed&&completed>=MIN_REPORT;
 // Never expose response IDs, timestamps, individual rows or participant names.
 if(exporting&&!detailsAvailable)throw error(409,'Экспорт пока недоступен.');
 const rows=detailsAvailable?await tx.spaceSurveyResponse.findMany({where:{surveyId:id},select:{answers:true,comments:true},take:5000}):[];
 const answers=rows.map(r=>r.answers as Answers),comments=rows.map(r=>(r.comments??{}) as Comments);
 await auditSurvey(tx,actor,id,exporting?'EXPORT':'REPORT',{},'GET','/api/surveys/:id/report');
 const mail=owner?await tx.spaceSurveyMail.groupBy({by:['state'],where:{surveyId:id,kind:{not:'CHAT_INVITE'}},_count:{_all:true}}):[];
 const chat=owner?await tx.spaceSurveyMail.groupBy({by:['state'],where:{surveyId:id,kind:'CHAT_INVITE'},_count:{_all:true}}):[];
 return {audienceCount:row.audienceCount,completed,coverage:row.audienceCount?Math.round(1000*completed/row.audienceCount)/10:0,answerCount:detailsAvailable?answers.reduce((sum,r)=>sum+Object.keys(r).length,0):null,closed,detailsAvailable,questions:detailsAvailable?aggregateAnswers(draft.questions,answers,comments):[],...(owner?{mail:Object.fromEntries(mail.map(m=>[m.state,m._count._all])),chat:Object.fromEntries(chat.map(m=>[m.state,m._count._all]))}:{})} satisfies SurveyReport;
 },{timeout:30000});
}));
