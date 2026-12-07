import { withSpaceMail } from './space-mail';
// SPACE_MAIL_V1
import { createSpaceSmtpTransport } from './smtp-transport';
export async function sendDiagnosticTripMail(job:{id:number;email:string;subject:string;body:string;source?:'work'}){
 const smtp=useRuntimeConfig().smtp;
 if(!smtp.host||!smtp.from)throw Object.assign(new Error('SMTP не настроен.'),{code:'SMTP_NOT_CONFIGURED'});
 const transport=createSpaceSmtpTransport(smtp);
 try{const info=await transport.sendMail(withSpaceMail({from:String(smtp.from),to:job.email,subject:job.subject,text:job.body,messageId:`<space-odis-${job.source??'trip'}-${job.id}@space.local>`}, { category:job.source==='work'?'ОДИС · Работы':'ОДИС · Командировки', siteUrl:String(useRuntimeConfig().siteUrl||''), automatic:true, tone:job.source==='work'&&job.subject.startsWith('Подходит срок работы')?'warning':'normal', action:{url:'/departments/diagnostic',label:'Открыть ОДИС'} }));if(!info.accepted?.length)throw Error('Адресат не принят почтовым сервером.');return String(info.messageId||'').slice(0,255);}finally{transport.close();}
}
