import { defineEventHandler } from 'h3';
import { prisma } from '../../utils/prisma';
import { surveyActor,cardOf } from '../../services/space-surveys';
export default defineEventHandler(async event=>{
 const actor=await surveyActor(event),uid=actor.user.id;
 const [owned,eligible,departments,groups]=await Promise.all([
  prisma.spaceSurvey.findMany({where:actor.isSystemAdmin?{}:{ownerId:uid},orderBy:{updatedAt:'desc'},take:300}),
  prisma.spaceSurveyParticipant.findMany({where:{userId:uid,survey:{state:{in:['PUBLISHED','CLOSED']},startAt:{lte:new Date()}}},include:{survey:true},orderBy:{surveyId:'desc'},take:300}),
  prisma.department.findMany({where:{isActive:true},select:{id:true,name:true},orderBy:{name:'asc'}}),
  prisma.spaceGroup.findMany({where:{isActive:true},select:{id:true,name:true},orderBy:{name:'asc'}}),
 ]);
 const allOwned=owned.map(row=>cardOf(row,actor));
 return {owned:allOwned,available:eligible.map(p=>({...cardOf(p.survey,actor),submitted:p.submitted})),departments,groups,canNotify:actor.isSystemAdmin};
});
