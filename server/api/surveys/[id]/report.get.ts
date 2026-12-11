import { defineEventHandler,getRouterParam,getQuery,setHeader } from 'h3';
import { prisma } from '../../../utils/prisma';
import { surveyEndpoint,surveyActor,error,manageable,draftOf,auditSurvey } from '../../../services/space-surveys';
import { aggregateSurvey,resultsPublished,CHAT_KINDS,RESULTS_EMAIL,RESULTS_CHAT } from '../../../services/space-survey-results';
import { buildSurveyWorkbook } from '../../../utils/space-survey-workbook';
import { positiveSurveyId } from '../../../../shared/utils/space-surveys';
export default defineEventHandler(surveyEndpoint('REPORT','GET','/api/surveys/:id/report',async event=>{
 const actor=await surveyActor(event);let id:number;try{id=positiveSurveyId(getRouterParam(event,'id'));}catch{throw error(400,'Некорректный ID.');}
 const query=getQuery(event),xlsx=query.format==='xlsx',exporting=xlsx||query.export==='1';
 const data=await prisma.$transaction(async tx=>{
  // Author-only, also re-check state inside the same transaction as the aggregate.
  await tx.$queryRaw`SELECT id FROM space_surveys WHERE id=${id} FOR UPDATE`;
  const row=await tx.spaceSurvey.findUnique({where:{id}});
  if(!row||!manageable(actor,row)||!['PUBLISHED','CLOSED'].includes(row.state))throw error(404,'Отчёт недоступен.');
  const aggregate=await aggregateSurvey(tx,row);
  if(exporting&&!aggregate.detailsAvailable)throw error(409,'Экспорт пока недоступен.');
  const counts=async (kind:string)=>Object.fromEntries((await tx.spaceSurveyMail.groupBy({by:['state'],where:{surveyId:id,kind},_count:{_all:true}})).map(m=>[m.state,m._count._all]));
  const mail=await tx.spaceSurveyMail.groupBy({by:['state'],where:{surveyId:id,kind:{notIn:[...CHAT_KINDS,RESULTS_EMAIL]}},_count:{_all:true}});
  const report={...aggregate,mail:Object.fromEntries(mail.map(m=>[m.state,m._count._all])),chat:await counts('CHAT_INVITE'),resultsMail:await counts(RESULTS_EMAIL),resultsChat:await counts(RESULTS_CHAT),canPublish:!['EXTERNAL','EXTERNAL_GROUP'].includes(draftOf(row).audience),published:resultsPublished(row)&&aggregate.detailsAvailable};
  await auditSurvey(tx,actor,id,exporting?'EXPORT':'REPORT',xlsx?{format:'xlsx'}:{},'GET','/api/surveys/:id/report');
  return {report,title:row.title,startAt:row.startAt,endAt:row.endAt};
 },{timeout:30000});
 if(!xlsx)return data.report;
 const file=buildSurveyWorkbook(data.report,{title:data.title,startAt:data.startAt,endAt:data.endAt});
 setHeader(event,'Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
 setHeader(event,'Content-Disposition',`attachment; filename="space-survey-${id}.xlsx"`);
 setHeader(event,'X-Content-Type-Options','nosniff');
 return file;
}));
