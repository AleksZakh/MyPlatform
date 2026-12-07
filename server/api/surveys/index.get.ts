import { defineEventHandler } from 'h3';
import { prisma } from '../../utils/prisma';
import { surveyEndpoint,surveyActor,cardOf,auditSurvey } from '../../services/space-surveys';
export default defineEventHandler(surveyEndpoint('LIST','GET','/api/surveys',async event=>{
 const actor=await surveyActor(event,true),uid=actor.user.id,canCreate=actor.user.authType==='DOMAIN';
 const owner={select:{fullName:true,login:true,deletedAt:true}} as const;
 const [owned,eligible,departments,groups,shared]=await Promise.all([
  canCreate?prisma.spaceSurvey.findMany({where:{ownerId:uid,state:{not:'DELETED'}},include:{owner},orderBy:{updatedAt:'desc'},take:300}):[],
  prisma.spaceSurveyParticipant.findMany({where:{userId:uid,OR:[{submitted:true,survey:{state:{in:['PUBLISHED','CLOSED','DELETED']}}},{submitted:false,survey:{state:'PUBLISHED',startAt:{lte:new Date()},endAt:{gt:new Date()}}}]},select:{survey:{include:{owner}},submitted:true},orderBy:{surveyId:'desc'},take:300}),
  canCreate?prisma.department.findMany({where:{isActive:true},select:{id:true,name:true},orderBy:{name:'asc'}}):[],
  canCreate?prisma.spaceGroup.findMany({where:{isActive:true},select:{id:true,name:true},orderBy:{name:'asc'}}):[],
  canCreate?prisma.spaceSurveyTemplateEditor.findMany({where:{userId:uid,survey:{state:'TEMPLATE',ownerId:{not:null}}},select:{survey:{include:{owner}}},orderBy:{surveyId:'desc'},take:300}):[],
 ]);
 await auditSurvey(prisma,actor,null,'LIST',{},'GET');
 const allOwned=owned.map(row=>cardOf(row,actor));
 return {owned:allOwned,sharedTemplates:shared.map(({survey})=>({...cardOf(survey,actor),canManage:false,canEditTemplate:true})),available:eligible.map(p=>({...cardOf(p.survey,actor),audience:'ALL' as const,audienceCount:0,resultsShared:false,submitted:p.submitted})),departments,groups,canCreate,canNotify:canCreate&&actor.isSystemAdmin};
}));
