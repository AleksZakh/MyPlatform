import { prisma } from '../utils/prisma';
import { createSpaceSmtpTransport } from '../utils/smtp-transport';
import { withSpaceMail } from '../utils/space-mail';
import { maySendAutomaticEmail } from '../utils/automatic-email';
import { surveyPhase } from './space-surveys';
let running=false;
/** Small durable queue; never repeat a delivery whose SMTP outcome is unknown. */
export async function processSurveyMail(){
 if(running)return;running=true;
 try{
  await prisma.spaceSurveyMail.updateMany({where:{state:'SENDING',changedAt:{lt:new Date(Date.now()-10*60000)}},data:{state:'UNKNOWN',changedAt:new Date()}});
  const pending=await prisma.spaceSurveyMail.findMany({where:{state:'PENDING',availableAt:{lte:new Date()}},orderBy:{id:'asc'},take:10});
  for(const job of pending){
   const claim=await prisma.spaceSurveyMail.updateMany({where:{id:job.id,state:'PENDING'},data:{state:'SENDING',changedAt:new Date()}});if(!claim.count)continue;
   let result='SKIPPED',attempted=false;
   try{
    const [survey,user,member]=await Promise.all([prisma.spaceSurvey.findUnique({where:{id:job.surveyId}}),prisma.user.findUnique({where:{id:job.userId},select:{email:true,authType:true,status:true,deletedAt:true}}),prisma.spaceSurveyParticipant.findUnique({where:{surveyId_userId:{surveyId:job.surveyId,userId:job.userId}},select:{submitted:true}})]);
    const eligible=!!survey&&!!member&&!!user&&user.authType==='DOMAIN'&&['ACTIVE','PENDING_ACTIVATION'].includes(user.status)&&!user.deletedAt&&!!user.email;
    if(eligible&&survey&&user&&member&&((job.kind==='RESULT'&&surveyPhase(survey)==='CLOSED')||(['INVITE','REMINDER'].includes(job.kind)&&surveyPhase(survey)==='OPEN'&&!member.submitted))&&await maySendAutomaticEmail(job.userId)){
     const cfg=useRuntimeConfig(),smtp=cfg.smtp;
     const site=new URL(String(cfg.siteUrl||''));if(site.protocol!=='https:'||site.username||site.password||!smtp.host||!smtp.from)throw new Error('SMTP_CONFIG');
     const path=job.kind==='RESULT'?`/surveys?report=${survey.id}`:`/surveys?take=${survey.id}`;
     const url=new URL(path,site.origin).href;
     const title=job.kind==='RESULT'?'Результаты корпоративного опроса':job.kind==='REMINDER'?'Напоминание о корпоративном опросе':'Приглашение к корпоративному опросу';
     const text=`Здравствуйте!\n\n${title}: ${survey.title}.\n${job.kind==='RESULT'?'Обезличенный отчёт доступен в Space при достаточном числе ответов.':'Участие добровольное. Ответы в отчёте не связываются с вашим именем.'}\n\n${url}`;
     const transport=createSpaceSmtpTransport(smtp);
     try{attempted=true;const info=await transport.sendMail(withSpaceMail({from:String(smtp.from),to:user.email!,subject:'Space · '+title,text,messageId:`<space-survey-${job.id}@${site.hostname}>`},{category:'Центр проведения опросов',siteUrl:site.origin,automatic:true,action:{url,label:job.kind==='RESULT'?'Открыть отчёт':'Пройти опрос'}}));result=info.accepted?.length?'SENT':'FAILED';}finally{transport.close();}
    }
   }catch(e){if(!attempted){await prisma.spaceSurveyMail.updateMany({where:{id:job.id,state:'SENDING'},data:{state:'PENDING',availableAt:new Date(Date.now()+15*60000),changedAt:new Date()}});continue;}result='UNKNOWN';}
   await prisma.spaceSurveyMail.updateMany({where:{id:job.id,state:'SENDING'},data:{state:result,changedAt:new Date()}});
  }
 }finally{running=false;}
}
