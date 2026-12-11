import { prisma } from '../utils/prisma';
import { createSpaceSmtpTransport } from '../utils/smtp-transport';
import { withSpaceMail } from '../utils/space-mail';
import { maySendAutomaticEmail } from '../utils/automatic-email';
import { surveyPhase,auditSurvey } from './space-surveys';
import { CHAT_KINDS,RESULTS_EMAIL,resultsReady } from './space-survey-results';
let running=false;
/** Small durable queue; never repeat a delivery whose SMTP outcome is unknown. */
export async function processSurveyMail(){
 if(running)return;running=true;
 try{
  await prisma.$transaction(async tx=>{const stale=await tx.spaceSurveyMail.updateMany({where:{kind:{notIn:CHAT_KINDS},state:'SENDING',changedAt:{lt:new Date(Date.now()-10*60000)}},data:{state:'UNKNOWN',changedAt:new Date()}});if(stale.count)await auditSurvey(tx,null,null,'MAIL',{state:'UNKNOWN',count:stale.count},'JOB','space-survey-mail');});
  const pending=await prisma.spaceSurveyMail.findMany({where:{kind:{notIn:CHAT_KINDS},state:'PENDING',availableAt:{lte:new Date()}},orderBy:{id:'asc'},take:10});
  for(const job of pending){
   if(CHAT_KINDS.includes(job.kind))continue;
   const claim=await prisma.spaceSurveyMail.updateMany({where:{id:job.id,state:'PENDING'},data:{state:'SENDING',changedAt:new Date()}});if(!claim.count)continue;
   let result='SKIPPED',attempted=false,reason='NOT_ELIGIBLE';
   try{
    const [survey,user,member]=await Promise.all([prisma.spaceSurvey.findUnique({where:{id:job.surveyId}}),prisma.user.findUnique({where:{id:job.userId},select:{email:true,authType:true,status:true,deletedAt:true}}),prisma.spaceSurveyParticipant.findUnique({where:{surveyId_userId:{surveyId:job.surveyId,userId:job.userId}},select:{submitted:true}})]);
    if(job.kind==='TEMPLATE_SHARE'){
     const grant=survey?.state==='TEMPLATE'&&survey.ownerId!==null&&await prisma.spaceSurveyTemplateEditor.findUnique({where:{surveyId_userId:{surveyId:job.surveyId,userId:job.userId}},select:{userId:true}});
     if(grant&&user&&user.authType==='DOMAIN'&&['ACTIVE','PENDING_ACTIVATION'].includes(user.status)&&!user.deletedAt&&user.email){
      const cfg=useRuntimeConfig(),smtp=cfg.smtp;
      const site=new URL(String(cfg.siteUrl||''));if(site.protocol!=='https:'||site.username||site.password||!smtp.host||!smtp.from)throw new Error('SMTP_CONFIG');
      const url=new URL(`/surveys?template=${job.surveyId}`,site.origin).href;
      const transport=createSpaceSmtpTransport(smtp);
      // Deliberately link only: no questionnaire, answers, attachment, or access token.
      try{attempted=true;const info=await transport.sendMail({from:String(smtp.from),to:user.email,subject:'Space — доступ к шаблону опроса',text:url,messageId:`<space-survey-template-${job.id}@${site.hostname}>`});result=info.accepted?.length?'SENT':'FAILED';reason=result==='SENT'?'SMTP_ACCEPTED':'SMTP_REJECTED';}finally{transport.close();}
     }
    }else{
    const eligible=!!survey&&!!member&&!!user&&((user.authType==='DOMAIN'&&['ACTIVE','PENDING_ACTIVATION'].includes(user.status))||(user.authType==='EXTERNAL'&&user.status==='ACTIVE'))&&!user.deletedAt&&!!user.email;
    const publicResult=job.kind===RESULTS_EMAIL;
    const checkPublished=async()=>prisma.$transaction(async tx=>{
     await tx.$queryRaw`SELECT id FROM space_surveys WHERE id=${job.surveyId} FOR UPDATE`;
     const live=await tx.spaceSurvey.findUnique({where:{id:job.surveyId}});
     return !!live&&await resultsReady(tx,live);
    });
    const validPhase=!!survey&&!!member&&(publicResult?(user?.authType==='DOMAIN'&&await checkPublished()):((job.kind==='RESULT'&&surveyPhase(survey)==='CLOSED'&&member.submitted)||(['INVITE','REMINDER'].includes(job.kind)&&surveyPhase(survey)==='OPEN'&&!member.submitted)));
    const allowed=eligible&&validPhase?await maySendAutomaticEmail(job.userId):false;
    reason=!user||user.deletedAt?'ACCOUNT_UNAVAILABLE':!user.email?'NO_EMAIL':!eligible?'NOT_ELIGIBLE':!validPhase?'PHASE_OR_SUBMISSION':!allowed?'EMAIL_DISABLED':'DELIVERY';
    if(eligible&&survey&&user&&member&&validPhase&&allowed){
     const cfg=useRuntimeConfig(),smtp=cfg.smtp;
     const site=new URL(String(cfg.siteUrl||''));if(site.protocol!=='https:'||site.username||site.password||!smtp.host||!smtp.from)throw new Error('SMTP_CONFIG');
     const path=publicResult?`/surveys?results=${survey.id}`:`/surveys?take=${survey.id}`;
     const url=new URL(path,site.origin).href;
     const title=publicResult?'Опрос завершён — опубликованы итоги':job.kind==='RESULT'?'Результаты корпоративного опроса':job.kind==='REMINDER'?'Напоминание о корпоративном опросе':'Приглашение к корпоративному опросу';
     const text=`Здравствуйте!\n\n${title}: ${survey.title}.\n${publicResult?'Приглашаем ознакомиться с обезличенной сводной статистикой по ссылке. Требуется вход в Space.':job.kind==='RESULT'?'Опрос завершён. В Space доступны только ваши собственные ответы, если они были сохранены после обновления.':'Участие добровольное. Ответы в отчёте не связываются с вашим именем.'}\n\n${url}`;
     const transport=createSpaceSmtpTransport(smtp);
     try{attempted=true;const info=await transport.sendMail(withSpaceMail({from:String(smtp.from),to:user.email!,subject:'Space · '+title,text,messageId:`<space-survey-${job.id}@${site.hostname}>`},{category:'Центр проведения опросов',siteUrl:site.origin,automatic:true,action:{url,label:publicResult?'Посмотреть результаты':job.kind==='RESULT'?'Мои ответы':'Пройти опрос'}}));result=info.accepted?.length?'SENT':'FAILED';reason=result==='SENT'?'SMTP_ACCEPTED':'SMTP_REJECTED';}finally{transport.close();}
    }
    }
   }catch(e){if(!attempted){await prisma.$transaction(async tx=>{const changed=await tx.spaceSurveyMail.updateMany({where:{id:job.id,state:'SENDING'},data:{state:'PENDING',availableAt:new Date(Date.now()+15*60000),changedAt:new Date()}});if(changed.count)await auditSurvey(tx,null,job.surveyId,'MAIL',{kind:job.kind,state:'PENDING',retry:true,reason:'PRE_SEND_ERROR'},'JOB','space-survey-mail');});continue;}result='UNKNOWN';reason='SMTP_OUTCOME_UNKNOWN';}
   await prisma.$transaction(async tx=>{const changed=await tx.spaceSurveyMail.updateMany({where:{id:job.id,state:'SENDING'},data:{state:result,changedAt:new Date()}});if(changed.count)await auditSurvey(tx,null,job.surveyId,'MAIL',{kind:job.kind,state:result,reason},'JOB','space-survey-mail');});
  }
 }finally{running=false;}
}
