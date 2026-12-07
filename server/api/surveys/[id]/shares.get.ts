import { defineEventHandler,getRouterParam,getQuery } from 'h3';
import { prisma } from '../../../utils/prisma';
import { surveyEndpoint,surveyActor,error,manageable,auditSurvey,employeeWhere } from '../../../services/space-surveys';
import { positiveSurveyId } from '../../../../shared/utils/space-surveys';
export default defineEventHandler(surveyEndpoint('TEMPLATE_ACCESS','GET','/api/surveys/:id/shares',async event=>{
 const actor=await surveyActor(event);let id:number;try{id=positiveSurveyId(getRouterParam(event,'id'));}catch{throw error(400,'Некорректный ID.');}
 const row=await prisma.spaceSurvey.findUnique({where:{id},select:{ownerId:true,state:true,revision:true}});
 if(!row||row.state!=='TEMPLATE'||!manageable(actor,row))throw error(404,'Шаблон недоступен.');
 const query=getQuery(event),search=typeof query.search==='string'?query.search.trim().slice(0,120):'';
 const select={id:true,fullName:true,login:true,email:true,status:true,authType:true,deletedAt:true,department:{select:{name:true}}} as const;
 const [grants,found,mail]=await Promise.all([
  prisma.spaceSurveyTemplateEditor.findMany({where:{surveyId:id},select:{user:{select}},orderBy:{userId:'asc'}}),
  search.length>=2?prisma.user.findMany({where:{...employeeWhere,id:{not:actor.user.id},OR:[{fullName:{contains:search,mode:'insensitive'}},{login:{contains:search,mode:'insensitive'}}]},select,orderBy:[{fullName:'asc'},{id:'asc'}],take:51}):[],
  prisma.spaceSurveyMail.findMany({where:{surveyId:id,kind:'TEMPLATE_SHARE'},select:{userId:true,state:true}}),
 ]);
 const states=new Map(mail.map(m=>[m.userId,m.state]));
 const dto=(u:typeof found[number])=>({id:u.id,name:u.fullName||u.login||`Сотрудник #${u.id}`,department:u.department?.name??'',hasEmail:!!u.email,active:u.authType==='DOMAIN'&&!u.deletedAt&&['ACTIVE','PENDING_ACTIVATION'].includes(u.status),mailState:states.get(u.id)??null});
 // Do not expose email addresses or other directory attributes.
 await auditSurvey(prisma,actor,id,'TEMPLATE_ACCESS',{},'GET','/api/surveys/:id/shares');
 return {revision:row.revision,editors:grants.map(g=>dto(g.user)),people:found.slice(0,50).map(dto),more:found.length>50};
}));
