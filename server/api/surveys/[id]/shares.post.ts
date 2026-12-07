import { defineEventHandler,getRouterParam,readBody } from 'h3';
import { Prisma } from '@prisma/client';
import { prisma } from '../../../utils/prisma';
import { surveyEndpoint,surveyActor,requireSurveyWrite,error,manageable,auditSurvey,employeeWhere } from '../../../services/space-surveys';
import { positiveSurveyId } from '../../../../shared/utils/space-surveys';
export default defineEventHandler(surveyEndpoint('TEMPLATE_SHARE','POST','/api/surveys/:id/shares',async event=>{
 const actor=await surveyActor(event);requireSurveyWrite(event);
 const raw=await readBody(event);let id:number,revision:number,editorIds:number[];
 try{
  id=positiveSurveyId(getRouterParam(event,'id'));
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||!Array.isArray(raw.editorIds)||raw.editorIds.length>30||typeof raw.sendEmail!=='boolean'||Object.keys(raw).some(k=>!['editorIds','revision','sendEmail'].includes(k)))throw Error();
  revision=positiveSurveyId(raw.revision);editorIds=[...new Set<number>(raw.editorIds.map(positiveSurveyId))];
  if(editorIds.includes(actor.user.id))throw Error();
 }catch{throw error(400,'Выберите до 30 сотрудников и укажите актуальную версию шаблона.');}
 try{return await prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM space_surveys WHERE id=${id} FOR UPDATE`;
  const row=await tx.spaceSurvey.findUnique({where:{id},select:{id:true,ownerId:true,state:true,revision:true}});
  if(!row||row.state!=='TEMPLATE'||!manageable(actor,row))throw error(404,'Шаблон недоступен.');
  if(row.revision!==revision)throw error(409,'Шаблон изменён. Откройте его заново.');
  const users=await tx.user.findMany({where:{...employeeWhere,id:{in:editorIds}},select:{id:true,email:true}});
  if(users.length!==editorIds.length)throw error(400,'Некоторые сотрудники недоступны. Обновите список.');
  const old=await tx.spaceSurveyTemplateEditor.findMany({where:{surveyId:id},select:{userId:true}});
  const existing=new Set(old.map(g=>g.userId)),next=new Set(editorIds);
  const added=editorIds.filter(uid=>!existing.has(uid)),removed=[...existing].filter(uid=>!next.has(uid));
  if(removed.length){
   await tx.spaceSurveyTemplateEditor.deleteMany({where:{surveyId:id,userId:{in:removed}}});
   await tx.spaceSurveyMail.updateMany({where:{surveyId:id,kind:'TEMPLATE_SHARE',userId:{in:removed},state:'PENDING'},data:{state:'SKIPPED',changedAt:new Date()}});
  }
  if(added.length)await tx.spaceSurveyTemplateEditor.createMany({data:added.map(userId=>({surveyId:id,userId}))});
  let queued=0;
  const emailIds=raw.sendEmail?users.filter(u=>!!u.email).map(u=>u.id):[];
  if(emailIds.length){
   const now=new Date();
   const created=await tx.spaceSurveyMail.createMany({data:emailIds.map(userId=>({surveyId:id,userId,kind:'TEMPLATE_SHARE',availableAt:now})),skipDuplicates:true});queued+=created.count;
   // A revoked, not yet sent invitation can be queued once again when access is re-granted.
   const restored=await tx.spaceSurveyMail.updateMany({where:{surveyId:id,kind:'TEMPLATE_SHARE',userId:{in:added.filter(uid=>emailIds.includes(uid))},state:'SKIPPED'},data:{state:'PENDING',availableAt:now,changedAt:now}});queued+=restored.count;
  }
  const changed=await tx.spaceSurvey.updateMany({where:{id,revision,state:'TEMPLATE',ownerId:actor.user.id},data:{revision:{increment:1}}});
  if(!changed.count)throw error(409,'Шаблон изменился.');
  await auditSurvey(tx,actor,id,'TEMPLATE_SHARE',{added,removed,editorCount:editorIds.length,queued,sendEmail:raw.sendEmail},'POST','/api/surveys/:id/shares');
  return {revision:revision+1,added:added.length,removed:removed.length,queued,withoutEmail:raw.sendEmail?users.filter(u=>!u.email).length:0};
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:15000});}catch(e){if((e as {code?:string})?.code==='P2034')throw error(409,'Конкурирующее изменение. Обновите данные.');throw e;}
}));
