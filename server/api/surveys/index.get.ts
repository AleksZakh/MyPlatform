import { defineEventHandler } from 'h3';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../utils/prisma';
import { surveyEndpoint,surveyActor,cardOf,auditSurvey,PUBLICATION_KEY } from '../../services/space-surveys';
import { resultsPublished } from '../../services/space-survey-results';
import { MIN_REPORT } from '../../../shared/utils/space-surveys';
export default defineEventHandler(surveyEndpoint('LIST','GET','/api/surveys',async event=>{
 const actor=await surveyActor(event,true),uid=actor.user.id,canCreate=actor.user.authType==='DOMAIN';
 const owner={select:{fullName:true,login:true,deletedAt:true}} as const;
 const publishedWhere:Prisma.SpaceSurveyParticipantWhereInput={survey:{state:{in:['PUBLISHED','CLOSED']},definition:{path:[PUBLICATION_KEY],equals:true},OR:[{state:'CLOSED'},{endAt:{lte:new Date()}}]}};
 const [owned,eligible,departments,groups,shared]=await Promise.all([
  canCreate?prisma.spaceSurvey.findMany({where:{ownerId:uid,state:{not:'DELETED'}},include:{owner},orderBy:{updatedAt:'desc'},take:300}):[],
  prisma.spaceSurveyParticipant.findMany({where:{userId:uid,OR:[{submitted:true,survey:{state:{in:['PUBLISHED','CLOSED','DELETED']}}},{submitted:false,survey:{state:'PUBLISHED',startAt:{lte:new Date()},endAt:{gt:new Date()}}},...(canCreate?[publishedWhere]:[])]},select:{survey:{include:{owner}},submitted:true},orderBy:{surveyId:'desc'},take:300}),
  canCreate?prisma.department.findMany({where:{isActive:true},select:{id:true,name:true},orderBy:{name:'asc'}}):[],
  canCreate?prisma.spaceGroup.findMany({where:{isActive:true},select:{id:true,name:true},orderBy:{name:'asc'}}):[],
  canCreate?prisma.spaceSurveyTemplateEditor.findMany({where:{userId:uid,survey:{state:'TEMPLATE',ownerId:{not:null}}},select:{survey:{include:{owner}}},orderBy:{surveyId:'desc'},take:300}):[],
 ]);
 await auditSurvey(prisma,actor,null,'LIST',{},'GET');
 const publishedIds=canCreate?eligible.filter(p=>resultsPublished(p.survey)).map(p=>p.survey.id):[];
 const counts=publishedIds.length?await prisma.spaceSurveyResponse.groupBy({by:['surveyId'],where:{surveyId:{in:publishedIds}},_count:{_all:true}}):[];
 const ready=new Set(counts.filter(c=>c._count._all>=MIN_REPORT).map(c=>c.surveyId));
 const allOwned=owned.map(row=>cardOf(row,actor));
 return {owned:allOwned,sharedTemplates:shared.map(({survey})=>({...cardOf(survey,actor),canManage:false,canEditTemplate:true})),available:eligible.map(p=>({...cardOf(p.survey,actor),audience:'ALL' as const,audienceCount:0,resultsShared:ready.has(p.survey.id),submitted:p.submitted})),departments,groups,canCreate,canNotify:canCreate&&actor.isSystemAdmin};
}));
