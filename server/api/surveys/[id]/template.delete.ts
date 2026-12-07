import { defineEventHandler,getRouterParam,readBody } from 'h3';
import { Prisma } from '@prisma/client';
import { prisma } from '../../../utils/prisma';
import { surveyEndpoint,surveyActor,requireSurveyWrite,error,manageable,auditSurvey } from '../../../services/space-surveys';
import { positiveSurveyId } from '../../../../shared/utils/space-surveys';
export default defineEventHandler(surveyEndpoint('TEMPLATE_DELETE','DELETE','/api/surveys/:id/template',async event=>{
 const actor=await surveyActor(event);requireSurveyWrite(event);
 const raw=await readBody(event);let id:number,revision:number;
 try{ id=positiveSurveyId(getRouterParam(event,'id'));if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length!==1||!Object.hasOwn(raw,'revision'))throw Error();revision=positiveSurveyId(raw.revision); }catch{throw error(400,'Укажите актуальную версию шаблона.');}
 try{return await prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM space_surveys WHERE id=${id} FOR UPDATE`;
  const row=await tx.spaceSurvey.findUnique({where:{id},select:{id:true,title:true,state:true,ownerId:true,revision:true,launchedAt:true}});
  if(!row||row.state!=='TEMPLATE'||!manageable(actor,row))throw error(404,'Шаблон недоступен.');
  if(row.revision!==revision)throw error(409,'Шаблон изменился. Откройте актуальную версию.');
  // Never delete a run or any associated response, even if legacy state is inconsistent.
  if(row.launchedAt||await tx.spaceSurveyParticipant.count({where:{surveyId:id}})||await tx.spaceSurveyResponse.count({where:{surveyId:id}}))throw error(409,'Обнаружены данные проведённого опроса. Удаление запрещено.');
  // Existing foreign keys cascade only this template's grants and mail jobs.
  const deleted=await tx.spaceSurvey.deleteMany({where:{id,ownerId:actor.user.id,state:'TEMPLATE',revision,launchedAt:null}});
  if(!deleted.count)throw error(409,'Шаблон изменился.');
  await auditSurvey(tx,actor,id,'TEMPLATE_DELETE',{title:row.title,revision},'DELETE','/api/surveys/:id/template');
  return {deleted:true};
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:15000});}catch(e){if((e as {code?:string})?.code==='P2034')throw error(409,'Конкурирующее изменение. Откройте шаблон заново.');throw e;}
}));
