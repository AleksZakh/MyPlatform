import { defineEventHandler,getRouterParam,readBody } from 'h3';
import { Prisma } from '@prisma/client';
import { prisma } from '../../../utils/prisma';
import { surveyEndpoint,surveyActor,requireSurveyWrite,error,manageable,auditSurvey,surveyPhase } from '../../../services/space-surveys';
import { positiveSurveyId } from '../../../../shared/utils/space-surveys';

/** Logical deletion: preserve anonymous responses and participants' personal receipts.
 * Never grant access to someone else's survey, even to a system administrator. */
export default defineEventHandler(surveyEndpoint('DELETE','DELETE','/api/surveys/:id/run',async event=>{
 const actor=await surveyActor(event);requireSurveyWrite(event);
 const raw=await readBody(event);let id:number,revision:number;
 try{id=positiveSurveyId(getRouterParam(event,'id'));if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).sort().join(',')!=='confirm,revision'||raw.confirm!==true)throw Error();revision=positiveSurveyId(raw.revision);}catch{throw error(400,'Подтвердите удаление актуальной версии опроса.');}
 try{return await prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM space_surveys WHERE id=${id} FOR UPDATE`;
  const row=await tx.spaceSurvey.findUnique({where:{id},select:{id:true,title:true,state:true,ownerId:true,revision:true,startAt:true,endAt:true}});
  if(!row||!manageable(actor,row))throw error(404,'Опрос недоступен.');
  if(surveyPhase(row)!=='CLOSED'||!['PUBLISHED','CLOSED'].includes(row.state))throw error(409,'Удалять можно только завершённые опросы.');
  if(row.revision!==revision)throw error(409,'Опрос изменился. Откройте актуальную версию.');
  // Update pending jobs first. This also locks them against concurrent claims.
  const cancelled=await tx.spaceSurveyMail.updateMany({where:{surveyId:id,state:'PENDING'},data:{state:'SKIPPED',changedAt:new Date()}});
  if(await tx.spaceSurveyMail.count({where:{surveyId:id,state:'SENDING'}}))throw error(409,'Ещё выполняется отправка уведомлений. Повторите удаление позже.');
  const changed=await tx.spaceSurvey.updateMany({where:{id,ownerId:actor.user.id,revision,state:row.state},data:{state:'DELETED',revision:{increment:1}}});
  if(!changed.count)throw error(409,'Опрос изменился.');
  await auditSurvey(tx,actor,id,'DELETE',{title:row.title,revision,mode:'LOGICAL',cancelledJobs:cancelled.count},'DELETE','/api/surveys/:id/run');
  return {deleted:true};
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:15000});}catch(e){if((e as {code?:string})?.code==='P2034')throw error(409,'Конкурирующее изменение. Повторите операцию.');throw e;}
}));
