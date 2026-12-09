import {getQuery,setHeader,type H3Event} from 'h3';
import {z} from 'zod';
import type {Prisma} from '@prisma/client';
import {prisma} from '../utils/prisma';
import {uptsActor} from './upts-access';
import {writeAuditEvent} from '../utils/auditLog';
import {parse} from './work/input';
import {fail} from './work/service';
const normalize=(s:string)=>s.trim().replace(/\s+/g,' ').toLocaleLowerCase('ru');
const clean=(s:string)=>s.trim().replace(/\s+/g,' ');
const kind=z.enum(['ROAD','LOCATION']);
export async function listReferences(event:H3Event){
 await uptsActor(event);
 setHeader(event,'Cache-Control','private, no-store');
 const q=parse(z.object({kind,road:z.string().max(500).optional(),parentId:z.coerce.number().int().positive().optional(),q:z.string().max(500).default(''),archive:z.enum(['0','1']).default('0'),after:z.coerce.number().int().nonnegative().default(0)}),getQuery(event));
 let parentId=q.parentId;
 if(q.kind==='LOCATION'&&!parentId){const road=await prisma.uptsReferenceEntry.findFirst({where:{kind:'ROAD',normalized:normalize(q.road||''),active:true},select:{id:true}});if(!road)return {items:[],more:false};parentId=road.id;}
 const items=await prisma.uptsReferenceEntry.findMany({where:{kind:q.kind,...(q.kind==='LOCATION'?{parentId}:{}),...(q.archive==='1'?{}:{active:true}),...(q.q?{normalized:{contains:normalize(q.q)}}:{}),id:{gt:q.after}},orderBy:{id:'asc'},take:51});
 return {items:items.slice(0,50),more:items.length>50};
}
export async function saveReference(event:H3Event,raw:unknown){
 const a=await uptsActor(event);
 const v=parse(z.object({id:z.number().int().positive().optional(),version:z.number().int().positive().optional(),kind,name:z.string().trim().min(1).max(500),parentId:z.number().int().positive().nullable().default(null),active:z.boolean().default(true)}).strict(),raw);
 if(v.kind==='ROAD'&&v.parentId||v.kind==='LOCATION'&&!v.parentId)fail(400,'Для местоположения выберите дорогу.');
 try{return await prisma.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261209)`;
  const old=v.id?await tx.uptsReferenceEntry.findUnique({where:{id:v.id}}):null;
  if(v.id&&(!old||old.version!==v.version))fail(409,'Запись изменена. Обновите справочник.');
  if(old&&(old.kind!==v.kind||old.parentId!==v.parentId))fail(400,'Перенос между справочниками недоступен. Создайте новую запись.');
  if(v.parentId){const parent=await tx.uptsReferenceEntry.findFirst({where:{id:v.parentId,kind:'ROAD'}});if(!parent||v.active&&!parent.active)fail(400,'Выберите действующую дорогу.');}
  const values={name:clean(v.name),normalized:normalize(v.name),active:v.active};
  const saved=old?await tx.uptsReferenceEntry.update({where:{id:old.id},data:{...values,version:{increment:1}}}):await tx.uptsReferenceEntry.create({data:{...values,kind:v.kind,parentId:v.parentId}});
  await writeAuditEvent({event,db:tx,actorUserId:a.id,category:'DATA',result:'SUCCESS',resourceKey:'upts.objects',entityType:'UptsReferenceEntry',entityId:saved.id,action:old?'UPDATE':'CREATE',afterData:{id:saved.id,name:saved.name,kind:saved.kind,parentId:saved.parentId,active:saved.active},note:'УПТС: изменение справочника'});
  return saved;
 });}catch(e:any){if(e.code==='P2002')fail(409,'Такое значение уже есть, в том числе в архиве.');throw e;}
}
export async function validateReferences(db:Prisma.TransactionClient,next:{road?:string|null;address?:string|null}|undefined,old?:{road?:string|null;address?:string|null}|null){
 if(!next)return;
 if(old&&next.road===old.road&&next.address===old.address)return;
 const road=next.road||'',address=next.address||'';
 if(!road){if(address)fail(400,'Сначала выберите автомобильную дорогу.');return;}
 const parent=await db.uptsReferenceEntry.findFirst({where:{kind:'ROAD',normalized:normalize(road),active:true}});
 if(!parent)fail(400,'Выберите действующую дорогу из справочника.');
 if(address){const location=await db.uptsReferenceEntry.findFirst({where:{kind:'LOCATION',parentId:parent.id,normalized:normalize(address),active:true}});if(!location)fail(400,'Выберите местоположение выбранной дороги из справочника.');}
}
