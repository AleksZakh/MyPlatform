import { defineEventHandler,getRouterParam,readBody } from 'h3';
import { Prisma } from '@prisma/client';
import { prisma } from '../../../utils/prisma';
import { surveyEndpoint,surveyActor,requireSurveyWrite,error,manageable,canEditSurveyTemplate,draftOf,cardOf,auditSurvey } from '../../../services/space-surveys';
import { positiveSurveyId,parseDraft } from '../../../../shared/utils/space-surveys';

/** A template is not a run. Clone the latest authorized saved revision, never its ACL or responses. */
export default defineEventHandler(surveyEndpoint('TEMPLATE_PREPARE','POST','/api/surveys/:id/prepare',async event=>{
 const actor=await surveyActor(event);requireSurveyWrite(event);
 const raw=await readBody(event);let id:number,revision:number;
 try{
  id=positiveSurveyId(getRouterParam(event,'id'));
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length!==1||!Object.hasOwn(raw,'revision'))throw Error();
  revision=positiveSurveyId(raw.revision);
 }catch{throw error(400,'Укажите актуальную версию шаблона.');}
 try{return await prisma.$transaction(async tx=>{
  // Same parent-row lock as v3 share/edit; revocation and snapshot are serialized.
  await tx.$queryRaw`SELECT id FROM space_surveys WHERE id=${id} FOR UPDATE`;
  const source=await tx.spaceSurvey.findUnique({where:{id}});
  if(!source||source.state!=='TEMPLATE'||!(manageable(actor,source)||await canEditSurveyTemplate(actor,source,tx)))throw error(404,'Шаблон недоступен.');
  if(source.revision!==revision)throw error(409,'Шаблон изменился. Откройте актуальную версию.');
  // Audience preset is a suggestion, not a membership snapshot. Dates and mail are personal to each launch.
  const draft=parseDraft({...draftOf(source),startAt:null,endAt:null,notifyLaunch:false,notifyReminder:false,notifyResults:false});
  const row=await tx.spaceSurvey.create({data:{ownerId:actor.user.id,title:draft.title,description:draft.description,definition:draft as unknown as Prisma.InputJsonValue,state:'DRAFT',startAt:null,endAt:null,launchedAt:null,audienceCount:0}});
  await auditSurvey(tx,actor,row.id,'TEMPLATE_PREPARE',{sourceTemplateId:id,sourceRevision:revision},'POST','/api/surveys/:id/prepare');
  return {...cardOf(row,actor),canEditTemplate:false,draft:draftOf(row),revision:row.revision};
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:15000});}catch(e){if((e as {code?:string})?.code==='P2034')throw error(409,'Конкурирующее изменение. Откройте шаблон заново.');throw e;}
}));
