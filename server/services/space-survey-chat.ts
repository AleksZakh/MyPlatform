import { randomUUID } from 'node:crypto';
import { prisma } from '../utils/prisma';
import { pairKey } from './chat/validation';
import { notifyDialog } from './chat/notify';
import { surveyPhase,auditSurvey } from './space-surveys';
import { CHAT_KINDS,RESULTS_CHAT,resultsReady } from './space-survey-results';

let running=false;
/** The chat job is committed atomically with the message. No SMTP or ambiguous external side effect. */
export async function processSurveyChatInvites(){
 if(running)return;running=true;
 try{
  const jobs=await prisma.spaceSurveyMail.findMany({where:{kind:{in:CHAT_KINDS},state:'PENDING',availableAt:{lte:new Date()}},select:{id:true,surveyId:true,userId:true,kind:true},orderBy:[{availableAt:'asc'},{id:'asc'}],take:25});
  for(const job of jobs){
   try{
    const conversationId=await prisma.$transaction(async tx=>{
     // Match close/launch lock order: survey first, queue row second. Serialize against closing/submission.
     await tx.$queryRaw`SELECT id FROM space_surveys WHERE id=${job.surveyId} FOR UPDATE`;
     const now=new Date();
     const claim=await tx.spaceSurveyMail.updateMany({where:{id:job.id,kind:job.kind,state:'PENDING',availableAt:{lte:now}},data:{state:'SENDING',changedAt:now}});
     if(!claim.count)return null;
     const finish=async(state:string,reason:string,availableAt?:Date)=>{
      await tx.spaceSurveyMail.update({where:{id:job.id},data:{state,changedAt:new Date(),...(availableAt?{availableAt}:{})}});
      await auditSurvey(tx,null,job.surveyId,job.kind,{kind:job.kind,state,reason},'JOB','space-survey-chat');
     };
     const survey=await tx.spaceSurvey.findUnique({where:{id:job.surveyId},select:{id:true,title:true,ownerId:true,state:true,startAt:true,endAt:true,definition:true}});
     const member=await tx.spaceSurveyParticipant.findUnique({where:{surveyId_userId:{surveyId:job.surveyId,userId:job.userId}},select:{submitted:true}});
     const publicResult=job.kind===RESULTS_CHAT;
     if(!survey||survey.ownerId===null||!member||(!publicResult&&member.submitted)){await finish('SKIPPED','NOT_ELIGIBLE');return null;}
     const phase=surveyPhase(survey,now);
     if(publicResult){
      if(!await resultsReady(tx,survey,now)){await finish('SKIPPED','RESULTS_UNAVAILABLE');return null;}
     }else if(phase==='SCHEDULED'&&survey.startAt){await finish('PENDING','NOT_STARTED',survey.startAt);return null;}
     if(!publicResult&&phase!=='OPEN'){await finish('SKIPPED','CLOSED');return null;}
     const [sender,recipient]=await Promise.all([
      tx.user.findUnique({where:{id:survey.ownerId},select:{id:true,status:true,authType:true,deletedAt:true}}),
      tx.user.findUnique({where:{id:job.userId},select:{id:true,status:true,authType:true,deletedAt:true}}),
     ]);
     if(!sender||sender.status!=='ACTIVE'||sender.deletedAt||sender.authType!=='DOMAIN'||!recipient||recipient.deletedAt||!['DOMAIN','EXTERNAL'].includes(recipient.authType)){await finish('SKIPPED','ACCOUNT_UNAVAILABLE');return null;}
     if(publicResult&&(recipient.authType!=='DOMAIN'||recipient.status!=='ACTIVE')){await finish('SKIPPED','ACCOUNT_INACTIVE');return null;}
     if(recipient.status==='PENDING_ACTIVATION'&&recipient.authType==='DOMAIN'){
      const later=new Date(Math.min(now.getTime()+15*60000,survey.endAt?.getTime()??now.getTime()));
      await finish('PENDING','WAITING_FOR_ACTIVATION',later);return null;
     }
     if(recipient.status!=='ACTIVE'){await finish('SKIPPED','ACCOUNT_INACTIVE');return null;}
     const self=sender.id===recipient.id,key=self?`survey:self:${recipient.id}`:pairKey(sender.id,recipient.id);
     // Same dialog identity as normal messenger. Never create a group containing the whole audience.
     const c=await tx.chatConversation.upsert({where:{pairKey:key},create:{pairKey:key,kind:self?'GROUP':'DIRECT',...(self?{name:'Space · Опросы',createdById:sender.id}:{})},update:{}});
     await tx.$queryRaw`SELECT id FROM chat_conversations WHERE id=${c.id} FOR UPDATE`;
     const live=await tx.chatConversation.findUniqueOrThrow({where:{id:c.id},select:{kind:true,archivedAt:true}});
     const ids=[...new Set([sender.id,recipient.id])];
     const existing=await tx.chatMember.findMany({where:{conversationId:c.id},select:{userId:true}});
     if(live.archivedAt||live.kind!==(self?'GROUP':'DIRECT')||existing.some(m=>!ids.includes(m.userId))){await finish('SKIPPED','DIALOG_UNAVAILABLE');return null;}
     await tx.chatMember.createMany({data:ids.map(userId=>({conversationId:c.id,userId,...(self?{role:'OWNER'}:{})})),skipDuplicates:true});
     const title=survey.title.replace(/[\r\n\u2028\u2029]+/g,' ').slice(0,180);
     const body=publicResult?`[Space · Центр опросов, автоматически]\nОпрос завершён: ${title}\nПосмотрите опубликованные обезличенные итоги.\n/surveys?results=${survey.id}`:`[Space · Центр опросов, автоматически]\nПриглашаем пройти опрос: ${title}\n/surveys?take=${survey.id}`;
     await tx.chatMessage.create({data:{conversationId:c.id,senderId:sender.id,clientId:randomUUID(),body}});
     await tx.chatConversation.update({where:{id:c.id},data:{updatedAt:new Date(),messageVersion:{increment:1}}});
     await finish('SENT','SAVED');return c.id;
    },{timeout:15000});
    if(conversationId!==null)await notifyDialog(conversationId);
   }catch{
    // A failed transaction rolls back both claim and message. Delay retries without touching sent rows.
    await prisma.spaceSurveyMail.updateMany({where:{id:job.id,kind:job.kind,state:'PENDING'},data:{availableAt:new Date(Date.now()+60000),changedAt:new Date()}});
    console.warn('[Space Surveys] Приглашение в чат не обработано; повтор через минуту.');
   }
  }
 }finally{running=false;}
}
