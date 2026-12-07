import {Prisma} from '@prisma/client';
import {prisma} from '../utils/prisma';
import {maySendAutomaticEmail} from '../utils/automatic-email';
import {createSpaceSmtpTransport} from '../utils/smtp-transport';
import {withSpaceMail} from '../utils/space-mail';
import {calendarResolver} from '../../shared/utils/diagnostic-calendar';
import {tripDateLabel} from '../../shared/utils/diagnostic-trips';

type Batch={id:bigint;source:string;recipient_id:number};
type Item={id:bigint|number;title:string;context:string;finish:string|null;path:string};
function eligibleUser(u:{status:string;authType:string;deletedAt:Date|null}){
 return !u.deletedAt&&(u.status==='ACTIVE'||u.authType==='DOMAIN'&&u.status==='PENDING_ACTIVATION');
}
async function workItems(batch:Batch):Promise<Item[]>{
 const rows=await prisma.$queryRaw<{id:bigint;task_id:number}[]>`SELECT id,task_id FROM assignment_email_items WHERE batch_id=${batch.id} AND state='pending' ORDER BY id`;
 if(!rows.length)return [];
 const user=await prisma.user.findUniqueOrThrow({where:{id:batch.recipient_id},select:{departmentId:true}});
 // Assigned project users must still be on the team. Shared tasks use their
 // current visibility. Never expose a task merely because an old queue row exists.
 const tasks=await prisma.workTask.findMany({where:{id:{in:rows.map(r=>r.task_id)},deletedAt:null,uptsContractId:null,assigneeId:batch.recipient_id,status:{notIn:['DONE','CANCELLED']},OR:[
  {projectId:{not:null},project:{archivedAt:null,OR:[{ownerId:batch.recipient_id},{members:{some:{userId:batch.recipient_id}}}]}},
  {projectId:null,OR:[{creatorId:batch.recipient_id},{visibility:'PARTICIPANTS'},...(user.departmentId?[{visibility:'DEPARTMENT',departmentId:user.departmentId,department:{isActive:true}}]:[])]}
 ]},select:{id:true,title:true,dueDate:true,project:{select:{name:true}}}});
 const byId=new Map(tasks.map(t=>[t.id,t]));
 return rows.flatMap(r=>{const t=byId.get(r.task_id);return t?[{id:r.id,title:t.title,context:t.project?'Проект: '+t.project.name:'Общая задача',finish:t.dueDate?.toISOString().slice(0,10)||null,path:`/shared-item?kind=work-task&id=${t.id}`}]:[];});
}
async function odisItems(batch:Batch):Promise<Item[]>{
 const rows=await prisma.$queryRaw<{id:number;employee:number;token:string;kind:string;work_id:number;name:string;number:string;finish:string|null;executor:string;assigned_employee:number|null;assigned_version:number|null}[]>`
 SELECT m.id,m.employee,m.token,m.kind,m.work_id,w.name,w.number,w.finish::text,w.executor,a.employee AS assigned_employee,a.assigned_version
 FROM odis.mail m JOIN odis.live_assignment w ON w.kind=m.kind AND w.id=m.work_id
 LEFT JOIN odis.assignment_owner a ON a.kind=w.kind AND a.work_id=w.id
 WHERE m.email_batch_id=${batch.id} AND m.reason='assigned' AND m.state='pending' AND m.employee=${batch.recipient_id}
 AND w.fact_finish IS NULL AND lower(trim(w.status)) IN ('planned','active','scheduled','performed','in_progress','overdue') ORDER BY m.id`;
 if(!rows.length)return [];
 const users=rows.some(r=>r.assigned_employee===null)?await prisma.user.findMany({where:{deletedAt:null},select:{id:true,login:true,fullName:true,email:true,status:true,authType:true}}):[];
 const resolve=calendarResolver(users.map(u=>({...u,name:u.fullName||u.login||String(u.id)})));
 return rows.filter(r=>String(r.assigned_version)===r.token&&(r.assigned_employee!==null?r.assigned_employee===batch.recipient_id:resolve(r.executor).ids.includes(batch.recipient_id))).map(r=>({id:r.id,title:r.name,context:'Договор: '+r.number,finish:r.finish,path:'/departments/diagnostic'}));
}
async function finish(batch:Batch,state:string,detail:string,validIds:Item['id'][]=[]){
 await prisma.$transaction(async tx=>{
  const owned=await tx.$executeRaw`UPDATE assignment_email_batches SET state=${state},detail=${detail},changed_at=now(),available_at=now()+interval '30 minutes' WHERE id=${batch.id} AND state='sending'`;
  if(!owned)return;
  if(batch.source==='odis'&&state!=='pending'){
   // cancelled/stale assignments stay closed; retries concern only this batch.
   const keep=validIds.length?Prisma.sql`id IN (${Prisma.join(validIds)})`:Prisma.sql`false`;
   await tx.$executeRaw`UPDATE odis.mail SET state=CASE WHEN ${keep} THEN ${state} ELSE 'cancelled' END,detail=${detail},changed_at=now() WHERE email_batch_id=${batch.id} AND state IN ('pending','sending')`;
  }else if(state!=='pending')await tx.$executeRaw`UPDATE assignment_email_items SET state=${state} WHERE batch_id=${batch.id} AND state='pending'`;
 });
}
export async function sendAssignmentEmail(batch:Batch,items:Item[],email:string){
 const cfg=useRuntimeConfig(),smtp=cfg.smtp;
 if(!smtp?.host||!smtp.from)throw Object.assign(Error('SMTP not configured'),{code:'SMTP_NOT_CONFIGURED'});
 const site=new URL(String(cfg.siteUrl));if(site.protocol!=='https:'&&site.protocol!=='http:')throw Object.assign(Error('Invalid site URL'),{code:'SMTP_NOT_CONFIGURED'});
 const label=batch.source==='odis'?'ОДИС':'Задачи и проекты';
 const links=items.map(t=>({url:new URL(t.path,site).href,label:batch.source==='odis'?'Открыть ОДИС':'Открыть карточку работы'}));
 const body=`Вам назначены работы: ${items.length}.\n\n`+items.map((item,i)=>`${i+1}. ${item.title}\n${item.context}\nОкончание: ${tripDateLabel(item.finish)}\n${links[i]!.url}`).join('\n\n');
 const transport=createSpaceSmtpTransport(smtp,20_000);
 try{const sent=await transport.sendMail(withSpaceMail({from:String(smtp.from),to:email,subject:`Space · ${label}: назначены работы (${items.length})`,messageId:`<space-assignment-${batch.id}@${site.hostname}>`,text:body},{category:label+' · Назначение работ',siteUrl:site.href,automatic:true,links}));if(!sent.accepted?.length)throw Object.assign(Error('Recipient rejected'),{code:'EENVELOPE'});return String(sent.messageId||'').slice(0,255);}finally{transport.close();}
}
export async function processAssignmentEmails(send=sendAssignmentEmail){
 // Do not blindly resend after an ambiguous crash following SMTP acceptance.
 await prisma.$executeRaw`UPDATE assignment_email_batches SET state='unknown',detail='Отправка прервана: проверьте журнал SMTP',changed_at=now() WHERE state='sending' AND changed_at<now()-interval '10 minutes'`;
 for(let i=0;i<20;i++){
  const [batch]=await prisma.$queryRaw<Batch[]>`UPDATE assignment_email_batches SET state='sending',attempts=attempts+1,changed_at=now() WHERE id=(SELECT id FROM assignment_email_batches WHERE state='pending' AND available_at<=now() ORDER BY available_at,id LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id,source,recipient_id`;
  if(!batch)break;
  let items:Item[]=[];
  try{
   const user=await prisma.user.findUnique({where:{id:batch.recipient_id},select:{email:true,status:true,authType:true,deletedAt:true}});
   if(!user||!eligibleUser(user)){await finish(batch,'cancelled','Получатель недоступен');continue;}
   items=batch.source==='work'?await workItems(batch):batch.source==='odis'?await odisItems(batch):[];
   if(!items.length){await finish(batch,'cancelled','Актуальных назначений нет');continue;}
   if(!await maySendAutomaticEmail(batch.recipient_id)){await finish(batch,'cancelled','Почтовые уведомления отключены получателем');continue;}
   if(!user.email){await finish(batch,'pending','Не указан адрес сотрудника',items.map(t=>t.id));continue;}
  }catch{await finish(batch,'pending','Не удалось проверить назначение или настройки получателя',items.map(t=>t.id));continue;}
  // Read/check failures above are safe to retry; SMTP uncertainty below is not.
  try{
   const user=await prisma.user.findUniqueOrThrow({where:{id:batch.recipient_id},select:{email:true}});
   const messageId=await send(batch,items,user.email!);
   await finish(batch,'sent',messageId,items.map(t=>t.id));
  }catch(e:any){
   const retry=['SMTP_NOT_CONFIGURED','EAUTH','EDNS','ECONNECTION','ECONNREFUSED','EENVELOPE'].includes(e?.code)||Number(e?.responseCode)>=400;
   await finish(batch,retry?'pending':'unknown',retry?'Отправка отложена: проверьте SMTP':'Доставка не подтверждена: проверьте журнал SMTP',items.map(t=>t.id));
  }
 }
}
