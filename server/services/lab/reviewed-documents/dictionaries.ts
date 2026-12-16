import { randomUUID } from 'node:crypto';
import { createError, type H3Event } from 'h3';
import type { Prisma, PrismaClient } from '@prisma/client';
import { writeAuditEvent, computeAuditDelta, buildCreateAuditDelta } from '~~/server/utils/auditLog';
import { isStatisticsOwner } from '~~/server/services/usage-owner';
import { REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE as RESOURCE } from '~~/shared/lab-reviewed-documents/catalog';
import { organizationLabel, normalizeDictionaryText, type DictionaryKind } from '~~/shared/lab-reviewed-documents/dictionaries';

export function invalid(message: string, statusCode=400): never { throw createError({statusCode, message, data:{message}}); }
export function idOf(v: unknown): number {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 1 || v > 2147483647) return invalid('Некорректный идентификатор.');
  return v;
}
export function textOf(v: unknown, required=true, max=1000): string {
  if (typeof v !== 'string' || v.length > max || /[\u0000-\u0008\u000E-\u001F]/.test(v)) return invalid('Некорректный текст.');
  let normalized: string;
  try { normalized=normalizeDictionaryText(v); } catch { return invalid('Непарные кавычки.'); }
  if (required && !normalized) return invalid('Заполните обязательное поле.');
  if (normalized !== v) return invalid('Подтвердите нормализованное значение перед сохранением.');
  return normalized;
}
function bool(v:unknown):boolean { if(typeof v!=='boolean')return invalid('Ожидается логическое значение.');return v; }
export async function recordDictionary(event:H3Event, db:Prisma.TransactionClient, action:string, note:string, entityType?:string, entityId?:number, before?:Record<string,unknown>, after?:Record<string,unknown>, target:string=RESOURCE) {
  const actor=event.context.usageActor;
  if(!actor?.id) return invalid('Не определён пользователь.',401);
  await writeAuditEvent({event,db,category:action==='VIEW'?'ACCESS':'DATA',action,result:'SUCCESS',resourceKey:RESOURCE,entityType,entityId,note,
    actorUserId:actor.id,actorLogin:actor.login,actorEmail:actor.email,actorAuthType:actor.authType,
    ...(after ? {changes:before?computeAuditDelta(before,after):buildCreateAuditDelta(after,Object.keys(after))} : {})});
  if(process.env.SPACE_STATISTICS_ENABLED!=='0'&&!isStatisticsOwner(actor))await db.usageEvent.create({data:{id:randomUUID(),actorId:actor.id,kind:action==='VIEW'&&target===RESOURCE?'PAGE':'CLICK',target,source:'SERVER'}});
}
/** Reads do not need an interactive transaction. Only the paired audit/usage writes do.
 * Do not return data before successful audit. Mutations still use their existing atomic transaction. */
export async function readAuditedDictionary<T>(event:H3Event, client:PrismaClient, read:(db:Prisma.TransactionClient)=>Promise<T>, note:string, target:string=RESOURCE):Promise<T> {
  let phase='read';
  let started=Date.now();
  const report=(failed=false,code?:string)=>{
    const elapsedMs=Date.now()-started;
    if(failed||elapsedMs>=1000)console.warn('[RRD DB]',{phase,target,elapsedMs,...(failed?{failed:true,code:code||'unknown'}:{})});
  };
  try {
    const result=await read(client);
    report();
    phase='audit';started=Date.now();
    await client.$transaction(db=>recordDictionary(event,db,'VIEW',note,undefined,undefined,undefined,undefined,target),{maxWait:5000,timeout:15000});
    report();
    return result;
  } catch(error:unknown) {
    const code=(error as {code?:string})?.code;
    report(true,code);
    if(code==='P2028'||code==='P2024'||code==='P2037')throw createError({statusCode:503,message:'База данных временно занята. Повторите загрузку.',data:{message:'База данных временно занята. Повторите загрузку.'}});
    throw error;
  }
}
export async function saveDictionary(db:Prisma.TransactionClient, kind:DictionaryKind, body:Record<string,unknown>) {
  const id=body.id===undefined?null:idOf(body.id);
  const isActive=bool(body.isActive);
  if(kind==='contracts') {
    const data={number:textOf(body.number,true,255),title:textOf(body.title??'',false,1000)||null,isActive};
    const before=id?await db.labReviewContract.findUnique({where:{id}}):null;
    if(id&&!before)return invalid('Договор не найден.',404);
    const duplicate=await db.labReviewContract.findFirst({where:{number:{equals:data.number,mode:'insensitive'},...(id?{id:{not:id}}:{})}});
    if(duplicate)return invalid('Такой номер договора уже существует.',409);
    const after=id?await db.labReviewContract.update({where:{id},data}):await db.labReviewContract.create({data});
    return {before,after,entity:'LabReviewContract'};
  }
  const name=textOf(body.name);
  if(kind==='counterparties') {
    if(organizationLabel(name)!==name)return invalid('Подтвердите оформление наименования организации.');
    const isSupplier=bool(body.isSupplier),isContractor=bool(body.isContractor);
    const isManufacturer=body.isManufacturer===undefined?body.manufacturerId!=null:bool(body.isManufacturer);
    if(!isSupplier&&!isContractor&&!isManufacturer)return invalid('Выберите хотя бы одну роль организации.');
    const manufacturerId=body.manufacturerId==null?null:idOf(body.manufacturerId);
    if(manufacturerId&&!await db.manufacturer.findFirst({where:{id:manufacturerId,deletedAt:null}}))return invalid('Производитель недоступен.');
    const before=id?await db.labReviewCounterparty.findUnique({where:{id}}):null;
    if(id&&!before)return invalid('Контрагент не найден.',404);
    if(before?.isSupplier&&!isSupplier && (await db.labReviewedDocument.count({where:{supplierId:id!}})||await db.labReviewSupplierManufacturer.count({where:{supplierId:id!}})))return invalid('Роль поставщика уже используется.',409);
    if(before?.isContractor&&!isContractor&&await db.labReviewedDocument.count({where:{contractorId:id!}}))return invalid('Роль подрядчика уже используется.',409);
    if(manufacturerId&&!isManufacturer)return invalid('Для связи с производителем нужна роль производителя.');
    if(before?.isManufacturer&&!isManufacturer&&await db.labReviewedDocumentMaterial.findFirst({where:{manufacturerId:id!},select:{id:true}}))return invalid('Роль производителя уже используется.',409);
    const removed=[before?.isManufacturer&&!isManufacturer?'manufacturers':'',before?.isSupplier&&!isSupplier?'suppliers':'',before?.isContractor&&!isContractor?'contractors':''].filter(Boolean);
    if(removed.length&&await db.rrdObjectPreference.findFirst({where:{organizationId:id!,role:{in:removed}},select:{objectId:true}}))return invalid('Сначала снимите соответствующую роль в карточке объекта.',409);
    if(manufacturerId&&await db.rrdSecondaryManufacturer.findUnique({where:{manufacturerId}}))return invalid('Этот производитель уже сопоставлен при переносе РРД.',409);
    if(id&&!isManufacturer&&before?.isManufacturer&&await db.rrdSecondaryManufacturer.count({where:{organizationId:id}}))return invalid('Есть соответствия с производителями входного контроля.',409);
    const data={name,isActive,isSupplier,isContractor,isManufacturer,manufacturerId,isLegacyCopy:false};
    if(await db.labReviewCounterparty.findFirst({where:{OR:[{name:{equals:name,mode:'insensitive'}},{aliases:{some:{alias:{equals:name,mode:'insensitive'}}}}],...(id?{id:{not:id}}:{})}}))return invalid('Такой контрагент уже существует.',409);
    const after=id?await db.labReviewCounterparty.update({where:{id},data}):await db.labReviewCounterparty.create({data});
    return {before,after,entity:'LabReviewCounterparty'};
  }
  if(kind==='layers') {
    const before=id?await db.labReviewConstructionLayer.findUnique({where:{id}}):null;
    if(id&&!before)return invalid('Конструктив не найден.',404);
    if(await db.labReviewConstructionLayer.findFirst({where:{name:{equals:name,mode:'insensitive'},...(id?{id:{not:id}}:{})}}))return invalid('Такой конструктив уже существует.',409);
    const data={name,isActive};
    const after=id?await db.labReviewConstructionLayer.update({where:{id},data}):await db.labReviewConstructionLayer.create({data});
    return {before,after,entity:'LabReviewConstructionLayer'};
  }
  const code=textOf(body.code,true,40);
  if(!/^[А-ЯЁA-Z0-9-]+$/.test(code))return invalid('Код: заглавные буквы, цифры или дефис.');
  const before=id?await db.labReviewDocumentType.findUnique({where:{id}}):null;
  if(id&&!before)return invalid('Код документа не найден.',404);
  if(before&&before.code!==code)return invalid('Присвоенный код изменять нельзя.');
  if(await db.labReviewDocumentType.findFirst({where:{OR:[{name:{equals:name,mode:'insensitive'}},{code:{equals:code,mode:'insensitive'}}],...(id?{id:{not:id}}:{})}}))return invalid('Такой код или название уже существует.',409);
  const data={name,isActive,code};
  const after=id?await db.labReviewDocumentType.update({where:{id},data}):await db.labReviewDocumentType.create({data:{...data,sequence:{create:{lastNumber:0}}}});
  return {before,after,entity:'LabReviewDocumentType'};
}
