import { randomUUID } from 'node:crypto';
import { createError, type H3Event } from 'h3';
import type { Prisma, PrismaClient } from '@prisma/client';
import { requirePermission } from '~~/server/services/access-control.service';
import { withAccessSubject } from '~~/server/services/access-subject';
import { REVIEWED_DOCUMENTS_RESOURCE as R } from '~~/shared/lab-reviewed-documents/catalog';
import { TEMPORARY_ACCESS_RESOURCE as RESOURCE, RRD_ADMIN_ACTIONS, moscowDay, dayText, grantState, period, positiveId } from '~~/shared/lab-reviewed-documents/temporary-access';
import { writeAuditEvent, computeAuditDelta, auditDenied } from '~~/server/utils/auditLog';
import { isStatisticsOwner } from '~~/server/services/usage-owner';
import { reviewerOptions } from './records';
const fail=(statusCode:number,message:string):never=>{throw createError({statusCode,message,data:{message}})};
const base={permanentOnly:true,auditDenial:false} as const;
const adminActions=[...RRD_ADMIN_ACTIONS].sort((a,b)=>Number(b[1]==='UPDATE')-Number(a[1]==='UPDATE')); 
export async function hasPermanentAdmin(event:H3Event){try{for(const [resource,action] of adminActions)await requirePermission(event,resource,action,base);return true;}catch(e){if((e as {statusCode?:number}).statusCode===403)return false;throw e;}}
export async function requirePermanentAdmin(event:H3Event){const p=await requirePermission(event,R,'VIEW',{permanentOnly:true});if(!await hasPermanentAdmin(event)){const actor=event.context.usageActor;if(actor?.id)await auditDenied({event,resourceKey:RESOURCE,action:'VIEW',actorUserId:actor.id,actorLogin:actor.login,actorEmail:actor.email,actorAuthType:actor.authType,note:'Управление замещением доступно только постоянному администратору РРД.'});return fail(403,'Управление замещением доступно только постоянному администратору РРД.');}return p.userId;}
type RecipientCheck = {eligible:boolean;reason:string|null};
const allowedRecipient:RecipientCheck={eligible:true,reason:null};
const blockedRecipient=(reason:string):RecipientCheck=>({eligible:false,reason});
/** Keep the list and mutation guard on the same permanent permission checks. */
async function baseOperator(event:H3Event,id:number):Promise<RecipientCheck>{
 return withAccessSubject(event,id,async probe=>{
  for(const action of ['VIEW','CREATE'] as const){
   try{await requirePermission(probe,R,action,base);}
   catch(e){if((e as {statusCode?:number}).statusCode===403)return blockedRecipient(`Нет базового права ${action==='VIEW'?'просмотра (VIEW)':'создания (CREATE)'} РРД`);throw e;}
  }
  for(const action of ['UPDATE','DELETE'] as const){
   try{await requirePermission(probe,R,action,base);return blockedRecipient(`Уже есть постоянное право ${action==='UPDATE'?'изменения (UPDATE)':'архивирования (DELETE)'}`);}
   catch(e){if((e as {statusCode?:number}).statusCode!==403)throw e;}
  }
  return allowedRecipient;
 });
}
export async function eligibleRecipient(event:H3Event,db:PrismaClient,id:number,actorId:number){
 if(id===actorId||!(await reviewerOptions(db)).some(x=>x.id===id))return fail(403,'Выберите другого действующего сотрудника центрального ОЛК.');
 const check=await baseOperator(event,id);if(!check.eligible)return fail(403,check.reason||'Недостаточно базовых полномочий РРД.');
}
const person={id:true,fullName:true,login:true} as const;
const include={user:{select:person},grantedBy:{select:person}} as const;
const personName=(u:{id:number;fullName:string|null;login:string|null})=>u.fullName||u.login||String(u.id);
function snapshot(g:{userId:number;grantedById:number;startsOn:Date;endsOn:Date;revokedAt:Date|null;revokedById:number|null;version:number}){return {userId:g.userId,grantedById:g.grantedById,startsOn:dayText(g.startsOn),endsOn:dayText(g.endsOn),revokedAt:g.revokedAt?.toISOString()??null,revokedById:g.revokedById,version:g.version};}
export async function auditGrant(event:H3Event,db:Prisma.TransactionClient,action:'VIEW'|'CREATE'|'UPDATE',target:string,note:string,grant?:Parameters<typeof snapshot>[0]&{id:number},before?:Parameters<typeof snapshot>[0]){const actor=event.context.usageActor;if(!actor?.id)return fail(401,'Не определён пользователь.');await writeAuditEvent({event,db,category:'ACCESS',action,result:'SUCCESS',resourceKey:RESOURCE,entityType:grant?'LabReviewTemporaryAccess':undefined,entityId:grant?.id,targetUserId:grant?.userId,actorUserId:actor.id,actorLogin:actor.login,actorEmail:actor.email,actorAuthType:actor.authType,note,...(grant?before?{changes:computeAuditDelta(snapshot(before),snapshot(grant))}:{afterData:snapshot(grant)}:{})});if(process.env.SPACE_STATISTICS_ENABLED!=='0'&&!isStatisticsOwner(actor))await db.usageEvent.create({data:{id:randomUUID(),actorId:actor.id,kind:'CLICK',target,source:'SERVER'}});}
export async function grantList(event:H3Event,db:PrismaClient,actorId:number){
 const today=moscowDay();
 const candidates:(Awaited<ReturnType<typeof reviewerOptions>>[number]&RecipientCheck)[]=[];
 let candidateWarning:string|null=null;
 let roster:Awaited<ReturnType<typeof reviewerOptions>>=[];
 try{roster=await reviewerOptions(db);}catch(e){if((e as {statusCode?:number}).statusCode!==503)throw e;candidateWarning='Не удалось получить актуальный состав ОЛК из AD. Назначение и продление недоступны; отзыв действует.';}
 for(const user of roster){
  let check:RecipientCheck;
  if(user.id===actorId)check=blockedRecipient('Текущий пользователь — нельзя назначить себя');
  else try{check=await baseOperator(event,user.id);}catch(e){if((e as {statusCode?:number}).statusCode!==503)throw e;check=blockedRecipient('Не удалось подтвердить доменные права (AD)');}
  candidates.push({...user,...check});
 }
 const current=await db.labReviewTemporaryAccess.findMany({where:{revokedAt:null,endsOn:{gte:today}},include,orderBy:[{id:'desc'}]});const history=await db.labReviewTemporaryAccess.findMany({where:{OR:[{revokedAt:{not:null}},{endsOn:{lt:today}}]},include,orderBy:[{id:'desc'}],take:100});const rows=[...current,...history];await db.$transaction(tx=>auditGrant(event,tx,'VIEW','rrd.access.list','Просмотр настроек временного замещения РРД'),{maxWait:5000,timeout:15000});return {today:dayText(today),candidates,candidateWarning,rows:rows.map(g=>({id:g.id,userId:g.userId,userName:personName(g.user),grantedById:g.grantedById,issuerName:personName(g.grantedBy),startsOn:dayText(g.startsOn),endsOn:dayText(g.endsOn),state:grantState(g,today),version:g.version,revokedAt:g.revokedAt?.toISOString()??null,expirationLoggedAt:g.expirationLoggedAt?.toISOString()??null})),limit:100};}
export function parseGrantRequest(raw:unknown){const x=raw as Record<string,unknown>|null;try{if(x?.operation==='create')return {operation:'create' as const,userId:positiveId(x.userId),raw:x};if(x?.operation==='update'||x?.operation==='revoke')return {operation:x.operation as 'update'|'revoke',id:positiveId(x.id),version:positiveId(x.version),raw:x};throw Error('Некорректная операция.');}catch(e){return fail(400,(e as Error).message);}}
function validatedPeriod(raw:unknown,today:Date,originalStart?:Date){try{return period(raw,today,originalStart);}catch(e){return fail(400,(e as Error).message);}}
async function noOverlap(db:Prisma.TransactionClient,userId:number,startsOn:Date,endsOn:Date,id?:number){if(await db.labReviewTemporaryAccess.findFirst({where:{userId,revokedAt:null,startsOn:{lte:endsOn},endsOn:{gte:startsOn},...(id?{id:{not:id}}:{})},select:{id:true}}))return fail(409,'У сотрудника уже есть замещение в этот период.');}
export async function mutateGrant(event:H3Event,db:Prisma.TransactionClient,actorId:number,input:ReturnType<typeof parseGrantRequest>,today=moscowDay()){
 if(input.operation==='create'){if(input.userId===actorId)return fail(403,'Нельзя назначить замещение себе.');const dates=validatedPeriod(input.raw,today);await noOverlap(db,input.userId,dates.startsOn,dates.endsOn);const row=await db.labReviewTemporaryAccess.create({data:{userId:input.userId,grantedById:actorId,...dates}});await auditGrant(event,db,'CREATE','rrd.access.grant','Назначено временное замещение РРД',row);return {id:row.id,version:row.version};}
 const old=await db.labReviewTemporaryAccess.findUnique({where:{id:input.id}});if(!old||old.version!==input.version||old.revokedAt||old.endsOn<today)return fail(409,'Замещение завершено или изменилось. Обновите список.');if(old.userId===actorId)return fail(403,'Нельзя менять собственное замещение.');
 const dates=input.operation==='update'?validatedPeriod(input.raw,today,old.startsOn):null;if(dates)await noOverlap(db,old.userId,dates.startsOn,dates.endsOn,old.id);
 const data=dates?{...dates,version:{increment:1}}:{revokedAt:new Date(),revokedById:actorId,version:{increment:1}};
 const result=await db.labReviewTemporaryAccess.updateMany({where:{id:old.id,version:old.version,revokedAt:null,endsOn:{gte:today}},data});if(result.count!==1)return fail(409,'Замещение изменилось. Обновите список.');const row=await db.labReviewTemporaryAccess.findUniqueOrThrow({where:{id:old.id}});await auditGrant(event,db,'UPDATE',dates?'rrd.access.update':'rrd.access.revoke',dates?'Изменён срок замещения РРД':'Досрочно отозвано замещение РРД',row,old);return {id:row.id,version:row.version};
}
/** Expiration is enforced by date in the permission guard even if the worker is down. CAS+audit in one transaction avoids duplicate system events across PM2 workers. */
export async function logExpiredGrants(db:PrismaClient,today=moscowDay()){
 const due=await db.labReviewTemporaryAccess.findMany({where:{revokedAt:null,endsOn:{lt:today},expirationLoggedAt:null},select:{id:true,userId:true,startsOn:true,endsOn:true,grantedById:true,version:true},take:50,orderBy:{id:'asc'}});
 for(const grant of due)await db.$transaction(async tx=>{const result=await tx.labReviewTemporaryAccess.updateMany({where:{id:grant.id,version:grant.version,revokedAt:null,endsOn:{lt:today},expirationLoggedAt:null},data:{expirationLoggedAt:new Date()}});if(result.count===1)await tx.auditLog.create({data:{category:'ACCESS',action:'UPDATE',result:'SUCCESS',resourceKey:RESOURCE,entityType:'LabReviewTemporaryAccess',entityId:grant.id,targetUserId:grant.userId,actorLogin:'system:rrd',actorEmail:'system:rrd',note:'Автоматическое окончание временного замещения РРД',afterData:{userId:grant.userId,grantedById:grant.grantedById,startsOn:dayText(grant.startsOn),endsOn:dayText(grant.endsOn)}}});},{maxWait:5000,timeout:15000});return due.length;
}
