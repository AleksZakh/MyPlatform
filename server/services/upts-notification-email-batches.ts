import {createSpaceSmtpTransport} from '../utils/smtp-transport';
import {withSpaceMail} from '../utils/space-mail';
import {maySendAutomaticEmail} from '../utils/automatic-email';
import {prisma} from '../utils/prisma';

// Each batch is committed with one bulk assignment. A short atomic lease protects
// SMTP delivery across workers; no database transaction remains open during SMTP.
export async function deliverUptsEmailBatches(){
 const now=new Date();
 const available={sentAt:null,nextAttemptAt:{lte:now},OR:[{lockedUntil:null},{lockedUntil:{lt:now}}]};
 const candidates=await prisma.uptsNotificationEmailBatch.findMany({where:available,orderBy:{createdAt:'asc'},take:20});
 for(const candidate of candidates){
  const lease=await prisma.uptsNotificationEmailBatch.updateMany({where:{id:candidate.id,...available},data:{lockedUntil:new Date(Date.now()+120000),attempts:{increment:1}}});
  if(!lease.count)continue;
  try{
   const recipient=await prisma.user.findUnique({where:{id:candidate.recipientId},select:{email:true,status:true,deletedAt:true}});
   if(!recipient||recipient.status!=='ACTIVE'||recipient.deletedAt)throw Error('Получатель недоступен.');
   const notices=await prisma.uptsNotification.findMany({where:{emailBatchId:candidate.id,recipientId:candidate.recipientId},orderBy:{taskId:'asc'}});
   const tasks=await prisma.workTask.findMany({where:{id:{in:notices.map(n=>n.taskId)},assigneeId:candidate.recipientId,deletedAt:null,uptsContract:{deletedAt:null}},select:{id:true}});
   const validIds=new Set(tasks.map(t=>t.id));
   const items=notices.filter(n=>validIds.has(n.taskId));
   const allowed=items.length>0 && await maySendAutomaticEmail(candidate.recipientId);
   if(allowed){
    if(!recipient.email)throw Error('Нет адреса email.');
    const cfg=useRuntimeConfig(),smtp=cfg.smtp;
    if(!smtp?.host||!smtp.from)throw Error('SMTP не настроен.');
    const site=new URL(String(cfg.siteUrl));if(!['http:','https:'].includes(site.protocol))throw Error('Неверный адрес Space.');
    const text=`Вам назначены работы: ${items.length}.\n\n`+items.map((item,index)=>`${index+1}. ${item.body}\n${new URL(`/shared-item?kind=work-task&id=${item.taskId}`,site).href}`).join('\n\n');
    const transport=createSpaceSmtpTransport(smtp,20_000);
    try{
     const sent=await transport.sendMail(withSpaceMail({from:String(smtp.from),to:recipient.email,subject:`Space · УПТС: назначены работы (${items.length})`,messageId:`<upts-batch-${candidate.id}@${site.hostname}>`,text},{category:"УПТС · Назначение работ",siteUrl:site.href,automatic:true,links:items.map(item=>({url:new URL(`/shared-item?kind=work-task&id=${item.taskId}`,site).href,label:"Открыть карточку работы"}))}));
     if(!sent.accepted?.length)throw Error('SMTP отклонил получателя.');
    }finally{transport.close();}
   }
   // Also close obsolete assignments: they must never be emailed individually.
   const sentAt=new Date();
   await prisma.$transaction(async tx=>{
    await tx.uptsNotificationEmailBatch.update({where:{id:candidate.id},data:{sentAt,lockedUntil:null,lastError:!items.length?'Отправка отменена: актуальных назначений нет.':!allowed?'Отправка пропущена по настройкам получателя.':null}});
    await tx.uptsNotification.updateMany({where:{emailBatchId:candidate.id},data:allowed?{emailSentAt:sentAt}:{emailSkippedAt:sentAt}});
   });
  }catch{
   await prisma.uptsNotificationEmailBatch.update({where:{id:candidate.id},data:{lockedUntil:null,lastError:'Не удалось отправить сводное письмо. Проверьте получателя и настройки SMTP.',nextAttemptAt:new Date(Date.now()+Math.min(3600000,30000*2**Math.min(candidate.attempts+1,7)))}});
  }
 }
}
