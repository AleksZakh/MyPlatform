import { withDeadlines } from './metrology';
import { Prisma } from '@prisma/client';
import { createError, getQuery, getRouterParam, readBody, setHeader, type H3Event } from 'h3';
import { prisma } from '../../utils/prisma';
import { writeAuditEvent, buildCreateAuditDelta, computeAuditDelta } from '../../utils/auditLog';
import { requirePermission } from '../access-control.service';
import { OINTO_REGISTRY_RESOURCE as RESOURCE, REGISTRY_PAGE_SIZE as SIZE, type RegistryRow, type RegistryRef, type AssignmentInput, type RegistryRefKind } from '../../../shared/ointo-registry';
import { RegistryInputError, createInput, updateInput, registryQuery, routeId, organizationInput } from './registry-input';
const bad=(message:string):never=>{throw createError({statusCode:400,message});};
const conflict=(message:string):never=>{throw createError({statusCode:409,message});};
const missing=():never=>{throw createError({statusCode:404,message:'Оборудование не найдено.'});};
function handle(e:unknown):never{
  if(e instanceof RegistryInputError)return bad(e.message);
  if(e instanceof Prisma.PrismaClientKnownRequestError){const pg=String(e.meta?.code||'');
    if(e.code==='P2002'||pg==='23505')return conflict('Код оборудования или инвентарный номер уже существует. Для общего номера выберите существующий бухгалтерский объект.');
    if(e.code==='P2003'||pg==='23503')return conflict('Связанная запись отсутствует или изменилась.');
    if(e.code==='P2034'||['40001','40P01'].includes(pg))return conflict('Конкурирующее изменение. Обновите данные.');
    if(pg==='23514')return bad('Данные нарушают ограничение целостности.');
  } throw e;
}
async function authorize(event:H3Event,action:'VIEW'|'CREATE'|'UPDATE'){
  setHeader(event,'Cache-Control','private, no-store');
  await requirePermission(event,'ointo.section','VIEW');
  const p=await requirePermission(event,RESOURCE,'VIEW');
  return action==='VIEW'?p:requirePermission(event,RESOURCE,action);
}
const joins=Prisma.sql`FROM "ointo_assets" a JOIN "ointo_catalog_items" c ON c.id=a."catalogItemId"
 JOIN "ointo_asset_types" t ON t.id=c."typeId"
 LEFT JOIN "ointo_accounting_assets" b ON b.id=a."accountingAssetId"
 LEFT JOIN "ointo_asset_assignments" s ON s."assetId"=a.id AND s."endedAt" IS NULL
 LEFT JOIN "app_users" mol ON mol.id=s."molId" LEFT JOIN "app_users" holder ON holder.id=s."holderId"
 LEFT JOIN "departments" d ON d.id=s."departmentId" LEFT JOIN "ointo_org_departments" od ON od.id=s."orgDepartmentId" LEFT JOIN "ointo_territories" terr ON terr.id=s."territoryId"
 LEFT JOIN "ointo_locations" loc ON loc.id=s."locationId" LEFT JOIN "ointo_asset_statuses" st ON st.id=s."statusId"
 LEFT JOIN "ointo_asset_compositions" p ON p."childId"=a.id AND p."endedAt" IS NULL
 LEFT JOIN "ointo_assets" pa ON pa.id=p."parentId" LEFT JOIN "ointo_catalog_items" pc ON pc.id=pa."catalogItemId"`;
const columns=Prisma.sql`a.id,a."equipmentCode",a."legacyId",a."catalogItemId",c.name,c.code AS "catalogCode",t.name AS "typeName",a."serialNumber",a.note,a.version,a."accountingAssetId",b."inventoryNumber",b."initialCost"::text AS "initialCost",to_char(b."accountingDate",'YYYY-MM-DD') AS "accountingDate",b.category,b.leased,p."parentId",pc.name AS "parentName",pa."equipmentCode" AS "parentCode",(SELECT count(*)::int FROM "ointo_asset_compositions" ch WHERE ch."parentId"=a.id AND ch."endedAt" IS NULL) AS "childrenCount",s."molId",s."holderId",s."departmentId",s."orgDepartmentId",s."territoryId",s."locationId",s."statusId",coalesce(nullif(mol."fullName",''),mol.login) AS "molName",coalesce(nullif(holder."fullName",''),holder.login) AS "holderName",CASE WHEN btrim(d.name) ~ '^[Оо][Ии][Нн][Тт][Оо]$' THEN 'ОИТО' ELSE d.name END AS "departmentName",CASE WHEN btrim(od.name) ~ '^[Оо][Ии][Нн][Тт][Оо]$' THEN 'ОИТО' WHEN od.code IN ('LEGACY-DEPT-329844F06CE314A0CC383D7F','LEGACY-TERR-329844F06CE314A0CC383D7F') AND btrim(od.name) ~ '^[Оо][Ии][Тт][Оо]$' THEN 'ОИТО (архив, уточнить)' ELSE od.name END AS "orgDepartmentName",CASE WHEN btrim(terr.name) ~ '^[Оо][Ии][Нн][Тт][Оо]$' THEN 'ОИТО' WHEN terr.code IN ('LEGACY-DEPT-329844F06CE314A0CC383D7F','LEGACY-TERR-329844F06CE314A0CC383D7F') AND btrim(terr.name) ~ '^[Оо][Ии][Тт][Оо]$' THEN 'ОИТО (архив, уточнить)' ELSE terr.name END AS "territoryName",loc.name AS "locationName",st.name AS "statusName",a."createdAt"`;
const sorts={name:Prisma.sql`c.name`,code:Prisma.sql`a."equipmentCode"`,inventory:Prisma.sql`b."inventoryNumber"`,date:Prisma.sql`b."accountingDate"`,id:Prisma.sql`a.id`};
async function one(db:Prisma.TransactionClient,id:number){const [row]=await db.$queryRaw<RegistryRow[]>`SELECT ${columns} ${joins} WHERE a.id=${id}`;return row??null;}
export async function listRegistry(event:H3Event){await authorize(event,'VIEW');try{
  const {q,page,sort,direction,mode,parentId,accountingFilter,compositionFilter}=registryQuery(getQuery(event));
  const scope=mode==='tree'?(parentId===null?Prisma.sql`AND p."parentId" IS NULL`:Prisma.sql`AND p."parentId"=${parentId}`):Prisma.empty;
  const accFilter=accountingFilter==='linked'?Prisma.sql`AND a."accountingAssetId" IS NOT NULL`:accountingFilter==='none'?Prisma.sql`AND a."accountingAssetId" IS NULL`:Prisma.empty;
  const childExists=Prisma.sql`EXISTS (SELECT 1 FROM "ointo_asset_compositions" ch WHERE ch."parentId"=a.id AND ch."endedAt" IS NULL)`;
  const compFilter=compositionFilter==='complex'?Prisma.sql`AND ${childExists}`:compositionFilter==='component'?Prisma.sql`AND p."parentId" IS NOT NULL`:compositionFilter==='standalone'?Prisma.sql`AND p."parentId" IS NULL AND NOT ${childExists}`:Prisma.empty;
  const where=Prisma.sql`WHERE (${q}='' OR strpos(lower(concat_ws(' ',c.name,c."shortName",c.code,c.model,t.name,a."equipmentCode",a."legacyId",a."serialNumber",a.note,b."inventoryNumber",to_char(b."accountingDate",'DD.MM.YYYY'),mol."fullName",mol.login,holder."fullName",holder.login,CASE WHEN btrim(d.name) ~ '^[Оо][Ии][Нн][Тт][Оо]$' THEN 'ОИТО' ELSE d.name END,CASE WHEN btrim(od.name) ~ '^[Оо][Ии][Нн][Тт][Оо]$' THEN 'ОИТО' WHEN od.code IN ('LEGACY-DEPT-329844F06CE314A0CC383D7F','LEGACY-TERR-329844F06CE314A0CC383D7F') AND btrim(od.name) ~ '^[Оо][Ии][Тт][Оо]$' THEN 'ОИТО (архив, уточнить)' ELSE od.name END,CASE WHEN btrim(terr.name) ~ '^[Оо][Ии][Нн][Тт][Оо]$' THEN 'ОИТО' WHEN terr.code IN ('LEGACY-DEPT-329844F06CE314A0CC383D7F','LEGACY-TERR-329844F06CE314A0CC383D7F') AND btrim(terr.name) ~ '^[Оо][Ии][Тт][Оо]$' THEN 'ОИТО (архив, уточнить)' ELSE terr.name END,loc.name,st.name,pc.name,pa."equipmentCode")),lower(${q}))>0) ${scope} ${accFilter} ${compFilter}`;
  const order=direction==='desc'?Prisma.sql`DESC`:Prisma.sql`ASC`;
  return await prisma.$transaction(async tx=>{const [count]=await tx.$queryRaw<{total:number}[]>`SELECT count(*)::int AS total ${joins} ${where}`;
    const data=await tx.$queryRaw<RegistryRow[]>`SELECT ${columns} ${joins} ${where} ORDER BY ${sorts[sort]} ${order} NULLS LAST,a.id ASC LIMIT ${SIZE} OFFSET ${(page-1)*SIZE}`;
    return {data:await withDeadlines(tx,data),total:count?.total??0,page,pageSize:SIZE};},{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
}catch(e){return handle(e);}}
export async function getRegistry(event:H3Event){await authorize(event,'VIEW');try{const row=await one(prisma,routeId(getRouterParam(event,'id')));return {data:row??missing()};}catch(e){return handle(e);}}
// All tables/columns in these fragments are server constants; reference search has registry VIEW only.
const references:Record<RegistryRefKind,{select:Prisma.Sql;from:Prisma.Sql;where:Prisma.Sql;search:Prisma.Sql}>= {
  materials:{select:Prisma.sql`id,concat(name,' · ',(SELECT symbol FROM ointo_units WHERE id=ointo_catalog_items."unitId")) AS name,code`,from:Prisma.sql`"ointo_catalog_items"`,where:Prisma.sql`"isActive" AND "trackingMode"='QUANTITY' AND EXISTS (SELECT 1 FROM ointo_units WHERE id=ointo_catalog_items."unitId" AND "isActive")`,search:Prisma.sql`concat_ws(' ',name,code,"shortName",model)`},
  catalog:{select:Prisma.sql`id,name,code`,from:Prisma.sql`"ointo_catalog_items"`,where:Prisma.sql`"isActive" AND "trackingMode"='SERIAL'`,search:Prisma.sql`concat_ws(' ',name,code,"shortName",model)`},
  accounting:{select:Prisma.sql`id,"inventoryNumber" AS name`,from:Prisma.sql`"ointo_accounting_assets"`,where:Prisma.sql`TRUE`,search:Prisma.sql`"inventoryNumber"`},
  parents:{select:Prisma.sql`a.id,c.name,a."equipmentCode" AS code`,from:Prisma.sql`"ointo_assets" a JOIN "ointo_catalog_items" c ON c.id=a."catalogItemId"`,where:Prisma.sql`TRUE`,search:Prisma.sql`concat_ws(' ',c.name,a."equipmentCode")`},
  users:{select:Prisma.sql`id,coalesce(nullif("fullName",''),login) AS name,login AS code`,from:Prisma.sql`"app_users"`,where:Prisma.sql`"authType"='DOMAIN' AND status='ACTIVE' AND "deletedAt" IS NULL AND login IS NOT NULL`,search:Prisma.sql`concat_ws(' ',"fullName",login)`},
  departments:{select:Prisma.sql`id,CASE WHEN btrim(name) ~ '^[Оо][Ии][Нн][Тт][Оо]$' THEN 'ОИТО' ELSE name END AS name`,from:Prisma.sql`"departments"`,where:Prisma.sql`"isActive"`,search:Prisma.sql`CASE WHEN btrim(name) ~ '^[Оо][Ии][Нн][Тт][Оо]$' THEN 'ОИТО' ELSE name END`},
  orgDepartments:{select:Prisma.sql`id,CASE WHEN btrim(name) ~ '^[Оо][Ии][Нн][Тт][Оо]$' THEN 'ОИТО' WHEN code IN ('LEGACY-DEPT-329844F06CE314A0CC383D7F','LEGACY-TERR-329844F06CE314A0CC383D7F') AND btrim(name) ~ '^[Оо][Ии][Тт][Оо]$' THEN 'ОИТО (архив, уточнить)' ELSE name END AS name,code`,from:Prisma.sql`"ointo_org_departments"`,where:Prisma.sql`"isActive"`,search:Prisma.sql`concat_ws(' ',CASE WHEN btrim(name) ~ '^[Оо][Ии][Нн][Тт][Оо]$' THEN 'ОИТО' WHEN code IN ('LEGACY-DEPT-329844F06CE314A0CC383D7F','LEGACY-TERR-329844F06CE314A0CC383D7F') AND btrim(name) ~ '^[Оо][Ии][Тт][Оо]$' THEN 'ОИТО (архив, уточнить)' ELSE name END,code)`},
  territories:{select:Prisma.sql`id,CASE WHEN btrim(name) ~ '^[Оо][Ии][Нн][Тт][Оо]$' THEN 'ОИТО' WHEN code IN ('LEGACY-DEPT-329844F06CE314A0CC383D7F','LEGACY-TERR-329844F06CE314A0CC383D7F') AND btrim(name) ~ '^[Оо][Ии][Тт][Оо]$' THEN 'ОИТО (архив, уточнить)' ELSE name END AS name,code`,from:Prisma.sql`"ointo_territories"`,where:Prisma.sql`"isActive"`,search:Prisma.sql`concat_ws(' ',CASE WHEN btrim(name) ~ '^[Оо][Ии][Нн][Тт][Оо]$' THEN 'ОИТО' WHEN code IN ('LEGACY-DEPT-329844F06CE314A0CC383D7F','LEGACY-TERR-329844F06CE314A0CC383D7F') AND btrim(name) ~ '^[Оо][Ии][Тт][Оо]$' THEN 'ОИТО (архив, уточнить)' ELSE name END,code)`},
  locations:{select:Prisma.sql`id,name,code`,from:Prisma.sql`"ointo_locations"`,where:Prisma.sql`"isActive"`,search:Prisma.sql`concat_ws(' ',name,code)`},
  statuses:{select:Prisma.sql`id,name,code`,from:Prisma.sql`"ointo_asset_statuses"`,where:Prisma.sql`"isActive"`,search:Prisma.sql`concat_ws(' ',name,code)`},
};
export async function listRegistryRefs(event:H3Event){await authorize(event,'VIEW');try{
  const kind=getRouterParam(event,'kind');if(!kind||!Object.prototype.hasOwnProperty.call(references,kind))return bad('Неизвестный справочник.');
  const r=references[kind as RegistryRefKind];const {q,page}=registryQuery(getQuery(event));
  const where=Prisma.sql`WHERE ${r.where} AND (${q}='' OR strpos(lower(${r.search}),lower(${q}))>0)`;
  return await prisma.$transaction(async tx=>{const [count]=await tx.$queryRaw<{total:number}[]>`SELECT count(*)::int AS total FROM ${r.from} ${where}`;
    const data=await tx.$queryRaw<RegistryRef[]>`SELECT ${r.select} FROM ${r.from} ${where} ORDER BY name,id LIMIT ${SIZE} OFFSET ${(page-1)*SIZE}`;
    return {data,total:count?.total??0,page,pageSize:SIZE};},{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
}catch(e){return handle(e);}}
export async function lock(tx:Prisma.TransactionClient){await tx.$queryRaw`SELECT 1::int AS locked FROM pg_advisory_xact_lock(17542205::bigint)`;await tx.$queryRaw`SELECT 1::int AS locked FROM pg_advisory_xact_lock(17542206::bigint)`;}
async function catalog(tx:Prisma.TransactionClient,id:number,previous?:number){const c=await tx.ointoCatalogItem.findUnique({where:{id},select:{isActive:true,trackingMode:true}});if(!c||c.trackingMode!=='SERIAL'||(!c.isActive&&id!==previous))return bad('Выберите действующую номенклатуру с поштучным учётом.');}
const assignmentKinds={molId:'users',holderId:'users',departmentId:'departments',orgDepartmentId:'orgDepartments',territoryId:'territories',locationId:'locations',statusId:'statuses'} as const;
export async function validateAssignment(tx:Prisma.TransactionClient,a:AssignmentInput){for(const k of Object.keys(assignmentKinds) as (keyof AssignmentInput)[]){const id=a[k];if(id===null)continue;const r=references[assignmentKinds[k]];const [found]=await tx.$queryRaw<{id:number}[]>`SELECT id FROM ${r.from} WHERE id=${id} AND ${r.where} FOR SHARE`;if(!found)return bad('Выбранная запись назначения не существует или не действует.');}}
const auditFields=['equipmentCode','catalogItemId','accountingAssetId','serialNumber','note','parentId','molId','holderId','departmentId','orgDepartmentId','territoryId','locationId','statusId'] as const;
function snapshot(row:RegistryRow){return Object.fromEntries(auditFields.map(k=>[k,row[k]]));}
export async function createRegistry(event:H3Event){const permission=await authorize(event,'CREATE');try{const input=createInput(await readBody<unknown>(event));
 return await prisma.$transaction(async tx=>{
   await lock(tx)
   return registerAsset(tx,event,permission,input)
 },{timeout:15000,maxWait:5000});
}catch(e){return handle(e);}}

// Both callers acquire the registry locks and validate permissions before entering.
export async function registerAsset(tx:Prisma.TransactionClient,event:H3Event,permission:Awaited<ReturnType<typeof authorize>>,input:ReturnType<typeof createInput>){
   await catalog(tx,input.catalogItemId);let accountingAssetId:number|null=null;
   if(input.accounting.mode==='existing'){const found=await tx.ointoAccountingAsset.findUnique({where:{id:input.accounting.id},select:{id:true}});if(!found)return bad('Бухгалтерский объект отсутствует.');accountingAssetId=found.id;}
   if(input.accounting.mode==='new'){const d=input.accounting.data;const acc=await tx.ointoAccountingAsset.create({data:{inventoryNumber:d.inventoryNumber,initialCost:d.initialCost===null?null:new Prisma.Decimal(d.initialCost),accountingDate:d.accountingDate?new Date(`${d.accountingDate}T00:00:00Z`):null,category:d.category,leased:d.leased},select:{id:true}});accountingAssetId=acc.id;
     await writeAuditEvent({event,db:tx,category:'DATA',result:'SUCCESS',action:'CREATE',resourceKey:RESOURCE,entityType:'OintoAccountingAsset',entityId:acc.id,actorUserId:permission.userId,actorLogin:permission.login,note:'ОИТО: создан бухгалтерский объект',changes:buildCreateAuditDelta(d,Object.keys(d))});}
   let a:AssignmentInput;
   if(input.parentId!==null){
     if(await tx.ointoOpenLoan.findUnique({where:{assetId:input.parentId}}))return conflict('Нельзя менять состав выданного оборудования до возврата.');
     const parent=await one(tx,input.parentId);if(!parent)return bad('Родительское оборудование отсутствует.');a={molId:parent.molId,holderId:parent.holderId,departmentId:parent.departmentId,orgDepartmentId:parent.orgDepartmentId,territoryId:parent.territoryId,locationId:parent.locationId,statusId:null};}
   else {a=input.assignment!;await validateAssignment(tx,a);}
   const asset=await tx.ointoAsset.create({data:{equipmentCode:input.equipmentCode,catalogItemId:input.catalogItemId,accountingAssetId,serialNumber:input.serialNumber,note:input.note},select:{id:true}});
   await tx.ointoAssetAssignment.create({data:{assetId:asset.id,...a}});
   if(input.parentId!==null)await tx.ointoAssetComposition.create({data:{parentId:input.parentId,childId:asset.id}});
   const after=await one(tx,asset.id);if(!after)throw new Error('OINTO: created asset not found');
   await writeAuditEvent({event,db:tx,category:'DATA',result:'SUCCESS',action:'CREATE',resourceKey:RESOURCE,entityType:'OintoAsset',entityId:after.id,actorUserId:permission.userId,actorLogin:permission.login,note:'ОИТО: регистрация оборудования',changes:buildCreateAuditDelta(snapshot(after),[...auditFields])});
   return {data:after};
}
// Organizational correction is a separate history-preserving operation.
// A complex must be moved as a whole; this endpoint deliberately handles standalone assets only.
export async function updateRegistryOrganization(event:H3Event){const permission=await authorize(event,'UPDATE');try{
 const id=routeId(getRouterParam(event,'id'));const input=organizationInput(await readBody<unknown>(event));
 return await prisma.$transaction(async tx=>{await lock(tx);const before=await one(tx,id);if(!before)return missing();
   if(before.version!==input.version)return conflict('Карточка уже изменена. Откройте её заново.');
   if(before.parentId!==null||before.childrenCount>0)return conflict('Для составного оборудования нужна единая операция перемещения комплекса.');
   const existing=await tx.ointoAssetAssignment.findMany({where:{assetId:id,endedAt:null},take:2});
   if(existing.length!==1)return conflict('Не найдена единственная текущая запись ответственности.');
   const a=existing[0];
   const fields=['orgDepartmentId','territoryId','departmentId'] as const;
   const next={molId:a.molId,holderId:a.holderId,departmentId:input.departmentId,orgDepartmentId:input.orgDepartmentId,territoryId:input.territoryId,locationId:a.locationId,statusId:a.statusId};
   for(const k of fields){if(next[k]===a[k]||next[k]===null)continue;const r=references[assignmentKinds[k]];
     const [found]=await tx.$queryRaw<{id:number}[]>`SELECT id FROM ${r.from} WHERE id=${next[k]} AND ${r.where} FOR SHARE`;
     if(!found)return bad('Выбранная запись отсутствует или архивирована.');}
   if(fields.every(k=>next[k]===a[k]))return {data:before};
   const [{at}]=await tx.$queryRaw<{at:Date}[]>`SELECT clock_timestamp()::timestamptz(3) AS at`;
   if(at<=a.startedAt)return conflict('Время назначения не изменилось. Повторите операцию.');
   const closed=await tx.ointoAssetAssignment.updateMany({where:{id:a.id,endedAt:null},data:{endedAt:at}});
   if(closed.count!==1)return conflict('Ответственность уже изменилась.');
   await tx.ointoAssetAssignment.create({data:{assetId:id,startedAt:at,...next}});
   const updated=await tx.ointoAsset.updateMany({where:{id,version:input.version},data:{version:{increment:1}}});
   if(updated.count!==1)return conflict('Карточка уже изменилась.');
   const after=await one(tx,id);if(!after)throw new Error('OINTO: updated asset not found');
   await writeAuditEvent({event,db:tx,category:'DATA',result:'SUCCESS',action:'UPDATE',resourceKey:RESOURCE,entityType:'OintoAsset',entityId:id,actorUserId:permission.userId,actorLogin:permission.login,note:'ОИТО: уточнение организационной принадлежности',changes:computeAuditDelta(snapshot(before),snapshot(after))});
   return {data:after};
 },{timeout:15000,maxWait:5000});
}catch(e){return handle(e);}}
export async function updateRegistry(event:H3Event){const permission=await authorize(event,'UPDATE');try{const id=routeId(getRouterParam(event,'id'));const input=updateInput(await readBody<unknown>(event));
 return await prisma.$transaction(async tx=>{await lock(tx);const before=await one(tx,id);if(!before)return missing();if(before.version!==input.version)return conflict('Карточка уже изменена. Откройте её заново.');await catalog(tx,input.catalogItemId,before.catalogItemId);
   const result=await tx.ointoAsset.updateMany({where:{id,version:input.version},data:{catalogItemId:input.catalogItemId,serialNumber:input.serialNumber,note:input.note,version:{increment:1}}});if(result.count!==1)return conflict('Карточка изменилась.');const after=await one(tx,id);if(!after)throw new Error('OINTO: updated asset not found');
   await writeAuditEvent({event,db:tx,category:'DATA',result:'SUCCESS',action:'UPDATE',resourceKey:RESOURCE,entityType:'OintoAsset',entityId:id,actorUserId:permission.userId,actorLogin:permission.login,note:'ОИТО: изменение характеристик оборудования',changes:computeAuditDelta(snapshot(before),snapshot(after))});return {data:after};
 },{timeout:15000,maxWait:5000});
}catch(e){return handle(e);}}
