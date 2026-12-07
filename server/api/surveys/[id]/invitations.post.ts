import { defineEventHandler,getRouterParam,readBody } from 'h3';
import { prisma } from '../../../utils/prisma';
import { surveyEndpoint,surveyActor,requireSurveyWrite,error,manageable,surveyPhase,auditSurvey } from '../../../services/space-surveys';
import { positiveSurveyId } from '../../../../shared/utils/space-surveys';

/** Add only missing invitations to an existing run; never re-send SENT/UNKNOWN/SKIPPED. */
export default defineEventHandler(surveyEndpoint('INVITATIONS','POST','/api/surveys/:id/invitations',async event=>{
 const actor=await surveyActor(event);requireSurveyWrite(event);
 let id:number;try{id=positiveSurveyId(getRouterParam(event,'id'));}catch{throw error(400,'Некорректный ID.');}
 const raw=await readBody(event);
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).sort().join(',')!=='channel,confirm'||raw.confirm!==true||!['chat','email'].includes(raw.channel))throw error(400,'Подтвердите канал отправки.');
 if(raw.channel==='email'&&!actor.isSystemAdmin)throw error(403,'Почтовые рассылки требуют прав системного администратора.');
 const kind=raw.channel==='chat'?'CHAT_INVITE':'INVITE';
 return prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM space_surveys WHERE id=${id} FOR UPDATE`;
  const row=await tx.spaceSurvey.findUnique({where:{id}});
  if(!row||!manageable(actor,row))throw error(404,'Опрос не найден.');
  const now=new Date(),phase=surveyPhase(row,now);
  if(!['OPEN','SCHEDULED'].includes(phase))throw error(409,'Опрос не проводится или завершён.');
  const recipients=await tx.spaceSurveyParticipant.findMany({where:{surveyId:id,submitted:false},select:{userId:true},take:5001});
  if(recipients.length>5000)throw error(409,'Аудитория превышает допустимый размер.');
  const at=row.startAt&&row.startAt>now?row.startAt:now;
  const result=recipients.length?await tx.spaceSurveyMail.createMany({data:recipients.map(({userId})=>({surveyId:id,userId,kind,availableAt:at})),skipDuplicates:true}):{count:0};
  const counts={queued:result.count,existing:recipients.length-result.count};
  await auditSurvey(tx,actor,id,'INVITATIONS',{kind,...counts},'POST','/api/surveys/:id/invitations');return counts;
 },{timeout:30000});
}));
