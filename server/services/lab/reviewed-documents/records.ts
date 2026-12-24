import { randomUUID } from 'node:crypto';
import { createError, type H3Event } from 'h3';
import type { Prisma, PrismaClient } from '@prisma/client';
import { writeAuditEvent, buildCreateAuditDelta, computeAuditDelta } from '~~/server/utils/auditLog';
import { isStatisticsOwner } from '~~/server/services/usage-owner';
import { adCache } from '~~/server/utils/adCache';
import { REVIEWED_DOCUMENTS_RESOURCE as RESOURCE } from '~~/shared/lab-reviewed-documents/catalog';
import { normalizeReviewDate } from '~~/shared/lab-reviewed-documents/date';
import { reviewToday, withoutMixture, reviewCurrentYear, isConcrete, parseConcrete, type ReviewCreateInput, type ReviewField, type ReviewLookup, type ReviewOption } from '~~/shared/lab-reviewed-documents/create';

const fail=(message:string,statusCode=409,field?:ReviewField):never=>{throw createError({statusCode,message,data:{message,...(field?{fieldErrors:{[field]:message}}:{})}})};
const nameSelect={id:true,name:true} as const;
const norm=(s:string|null|undefined)=>(s||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('ru');
const centralNames=new Set(['олк','отдел лабораторного контроля','отдел лабораторного контроля (олк)','олк (отдел лабораторного контроля)']);
/** Roster only; never grants portal access. Uses the existing AD snapshot, no LDAP inside a transaction. */
export async function reviewerOptions(db:PrismaClient):Promise<ReviewOption[]> {
  const cache=await adCache.get();
  if(!cache||!Number.isFinite(Date.parse(cache.lastUpdated))||Date.now()-Date.parse(cache.lastUpdated)>86400000) return fail('Кэш AD недоступен или старше суток. Обновите его в администрировании.',503);
  const people=new Map(cache.users.filter(u=>!u.accountDisabled&&u.directoryObjectId&&centralNames.has(norm(u.department))).map(u=>[u.directoryObjectId!.toLowerCase(),u]));
  const users=await db.user.findMany({where:{authType:'DOMAIN',status:'ACTIVE',deletedAt:null,directoryObjectId:{in:[...people.keys()],mode:'insensitive'}},select:{id:true,fullName:true,login:true,directoryObjectId:true},orderBy:[{fullName:'asc'},{id:'asc'}]});
  return users.map(u=>({id:u.id,name:people.get(u.directoryObjectId?.toLowerCase()||'')?.fullName||u.fullName||u.login||String(u.id)}));
}
export async function recordReview(event:H3Event,db:Prisma.TransactionClient,action:'VIEW'|'CREATE'|'UPDATE'|'DELETE'|'EXPORT',note:string,target:string,entityId?:number,after?:Record<string,unknown>,before?:Record<string,unknown>) {
  const actor=event.context.usageActor;if(!actor?.id)return fail('Не определён пользователь.',401);
  await writeAuditEvent({event,db,category:action==='VIEW'?'ACCESS':'DATA',action,result:'SUCCESS',resourceKey:RESOURCE,entityType:entityId?'LabReviewedDocument':undefined,entityId,note,actorUserId:actor.id,actorLogin:actor.login,actorEmail:actor.email,actorAuthType:actor.authType,...(after?{changes:before?computeAuditDelta(before,after):buildCreateAuditDelta(after,Object.keys(after))}:{})});
  if(process.env.SPACE_STATISTICS_ENABLED!=='0'&&!isStatisticsOwner(actor))await db.usageEvent.create({data:{id:randomUUID(),actorId:actor.id,kind:'CLICK',target,source:'SERVER'}});
}
export async function readReview<T>(event:H3Event,db:PrismaClient,read:()=>Promise<T>,note:string,target:string,entityId?:number,action:'VIEW'|'EXPORT'='VIEW'):Promise<T>{
  let phase='read',start=Date.now();
  try{const result=await read();if(Date.now()-start>=1000)console.warn('[RRD DB]',{phase,target,elapsedMs:Date.now()-start});phase='audit';start=Date.now();await db.$transaction(tx=>recordReview(event,tx,action,note,target,entityId),{maxWait:5000,timeout:15000});if(Date.now()-start>=1000)console.warn('[RRD DB]',{phase,target,elapsedMs:Date.now()-start});return result;}
  catch(e:unknown){const code=(e as {code?:string})?.code;if(['P2028','P2024','P2037'].includes(code||'')){console.warn('[RRD DB]',{phase,target,code,elapsedMs:Date.now()-start});return fail('База данных временно занята. Повторите загрузку.',503);}throw e;}
}
/** A configured hint narrows a lookup, never changes the document's validity. No active links => unfiltered. */
export async function reviewOptions(db:Prisma.TransactionClient,kind:ReviewLookup,search:string,page:number,filters:{contractorId?:number;manufacturerId?:number;objectId?:number;contractId?:number;typeId?:number;supplierId?:number;materialId?:number;all:boolean}){
  const {objectId,contractId,typeId,supplierId,materialId,all}=filters;
  const contains={contains:search,mode:'insensitive' as const};
  const paging={skip:(page-1)*25,take:26};const orderBy=[{name:'asc' as const},{id:'asc' as const}];
  let rows:ReviewOption[]=[],filtered=false;
  if(kind==='mixtures'){
    if(!typeId)return fail('Сначала выберите код документа.',400,'documentTypeId');
    const type=await db.labReviewDocumentType.findUnique({where:{id:typeId},select:{code:true}});
    if(!type||withoutMixture(type.code)||isConcrete(type.code))return {rows:[],hasNext:false,filtered:true};
    const choices=await db.labReviewedDocument.groupBy({
      by:['mixtureDescription'],
      where:{archivedAt:null,documentTypeId:typeId,mixtureDescription:{...contains,notIn:['','-','—','–','−']}},
      orderBy:[{_count:{mixtureDescription:'desc'}},{mixtureDescription:'asc'}],...paging
    });
    // A designation is a literal value. A zero ID denotes free text, never a foreign key.
    rows=choices.flatMap(r=>r.mixtureDescription?.trim()?[{id:0,name:r.mixtureDescription}]:[]);
    filtered=true;
  }
  if(kind==='objects')rows=await db.testObject.findMany({where:{deletedAt:null,...(search?{OR:[
    {name:contains},{fullName:contains},
    {reviewedDocumentContracts:{some:{contract:{isActive:true,number:contains},...(contractId?{contractId}:{})}}}
  ]}:{}),...(contractId?{reviewedDocumentContracts:{some:{contractId,contract:{isActive:true}}}}:{})},select:nameSelect,orderBy,...paging});
  if(kind==='contracts'){
    const list=await db.labReviewContract.findMany({where:{isActive:true,OR:[{number:contains},{title:contains}],...(objectId?{objects:{some:{objectId,object:{deletedAt:null}}}}:{})},select:{id:true,number:true,title:true},orderBy:[{number:'asc'},{id:'asc'}],...paging});rows=list.map(x=>({id:x.id,name:x.title?`${x.number} — ${x.title}`:x.number}));
  }
  if(kind==='suppliers'||kind==='contractors'){
    const role={AND:[{OR:[{isSupplier:true},{isContractor:true}]},{name:{notIn:['','-','—','–','−']}}]};
    const base={isActive:true,...role};const hint=objectId&&!all&&!(kind==='suppliers'&&filters.contractorId)?{objects:{some:{objectId}}}:null;
    filtered=!!hint&&!!await db.labReviewCounterparty.findFirst({where:{...base,...hint},select:{id:true}});
    rows=await db.labReviewCounterparty.findMany({where:{...base,OR:[{name:contains},{aliases:{some:{alias:contains}}}],...(filtered?hint:{}),...(!all&&objectId?{preferences:{none:{objectId,role:kind,hidden:true}}}:{})},select:nameSelect,orderBy,...paging});
  }
  if(kind==='layers')rows=await db.labReviewConstructionLayer.findMany({where:{isActive:true,name:contains},select:nameSelect,orderBy,...paging});
  if(kind==='types')rows=(await db.labReviewDocumentType.findMany({where:{isActive:true,OR:[{name:contains},{code:contains}]},select:{...nameSelect,code:true},orderBy:[{code:'asc'},{id:'asc'}],...paging})).map(x=>({...x,name:`${x.code} — ${x.name}`}));
  if(kind==='materials'){
    const hint=typeId&&!all?{reviewedDocumentTypes:{some:{documentTypeId:typeId}}}:null;
    filtered=!!hint&&!!await db.material.findFirst({where:{deletedAt:null,...hint},select:{id:true}});
    rows=await db.material.findMany({where:{deletedAt:null,name:contains,...(filtered?hint:{})},select:nameSelect,orderBy,...paging});
  }
  if(kind==='manufacturers'){
    // A missing triple must not be fabricated by crossing independent historical pairs.
    const manual=!all&&supplierId&&!materialId?{reviewedDocumentSuppliers:{some:{supplierId}}}:
      !all&&materialId&&!supplierId?{reviewedDocumentMaterials:{some:{materialId}}}:null;
    const base={isActive:true,isManufacturer:true,...(!all&&objectId?{preferences:{none:{objectId,role:kind,hidden:true}}}:{})};
    const source=manual?{OR:[{manufacturer:{is:manual}},{secondarySources:{some:{manufacturer:{is:manual}}}}]}:undefined;
    filtered=!!source&&!!await db.labReviewCounterparty.findFirst({where:{...base,...source},select:{id:true}});
    rows=await db.labReviewCounterparty.findMany({where:{...base,OR:[{name:contains},{aliases:{some:{alias:contains}}}],...(filtered&&source?{AND:[source]}:{})},select:nameSelect,orderBy,...paging});
  }
  return {rows:rows.slice(0,25),hasNext:rows.length>25,filtered};
}
/** Called only inside the serializable write transaction, with roster membership prechecked only for manual changes on edit. */
export async function validateReview(db:Prisma.TransactionClient,input:ReviewCreateInput,actorId:number,eligible:readonly number[],previous?:ReviewCreateInput){
  if(!await db.user.findFirst({where:{id:actorId,status:'ACTIVE',deletedAt:null},select:{id:true}}))return fail('Учётная запись автора недоступна.',403);
  if(previous&&input.reviewerIds.some(id=>!previous.reviewerIds.includes(id)&&!eligible.includes(id)))return fail('Проверяющий отсутствует в актуальном списке ОЛК.',409,'reviewerIds');
  const {reviewerIds:selection,materials,incomingDate,additionalObjectId,...fields}=input;
  // New and repeat records belong to the signed-in creator, independently of the cached AD list.
  const reviewerIds=previous?selection:[actorId];
  const date=normalizeReviewDate(incomingDate,reviewCurrentYear());if(!date)return fail('Некорректная дата.',400,'incomingDate');
  if(date.iso>reviewToday())return fail('Дата Входящего письма не может быть позже сегодняшней.',400,'incomingDate');
  const {objectId,contractId,supplierId,contractorId,constructionLayerId,documentTypeId}=fields;
  if(objectId!==previous?.objectId&&!await db.testObject.findFirst({where:{id:objectId,deletedAt:null},select:{id:true}}))return fail('Объект недоступен.',409,'objectId');
  if(contractId&&(contractId!==previous?.contractId||objectId!==previous?.objectId)&&!await db.labReviewContractObject.findFirst({where:{contractId,objectId,contract:{isActive:true}},select:{contractId:true}}))return fail('Договор не связан с выбранным объектом или отключён.',409,'contractId');
  if(contractorId!==previous?.contractorId&&!await db.labReviewCounterparty.findFirst({where:{id:contractorId,isActive:true,OR:[{isContractor:true},{isSupplier:true}],name:{notIn:['','-','—','–','−']}},select:{id:true}}))return fail('Подрядчик недоступен.',409,'contractorId');
  // The contractor can supply its own mix without a separate directory role.
  if(!supplierId || supplierId===contractorId)fields.supplierId=contractorId;
  else if(supplierId!==previous?.supplierId || supplierId===previous?.contractorId){
    const selected=await db.labReviewCounterparty.findFirst({where:{id:supplierId,isActive:true,OR:[{isSupplier:true},{isContractor:true}]},select:{id:true,name:true}});
    if(!selected)return fail('Поставщик недоступен.',409,'supplierId');
    if(selected.name!==undefined && ['','-','—','–','−'].includes(selected.name.trim()))fields.supplierId=contractorId;
  }
  if(constructionLayerId&&constructionLayerId!==previous?.constructionLayerId&&!await db.labReviewConstructionLayer.findFirst({where:{id:constructionLayerId,isActive:true},select:{id:true}}))return fail('Конструктив недоступен.',409,'constructionLayerId');
  const type=await db.labReviewDocumentType.findFirst({where:{id:documentTypeId,...(documentTypeId===previous?.documentTypeId?{}:{isActive:true})},select:{id:true,code:true}});if(!type)return fail('Код документа недоступен.',409,'documentTypeId');
  if(additionalObjectId){
    if(type.code!=='ТР'||additionalObjectId===objectId)return fail('Второй объект разрешён для ТР и должен отличаться от основного.',400,'additionalObjectId');
    if(!await db.testObject.findFirst({where:{id:additionalObjectId,deletedAt:null},select:{id:true}}))return fail('Второй объект недоступен.',409,'additionalObjectId');
  }
  // Undefined leaves existing and imported records untouched. Null clears a changed specification.
  let concrete: {kind:string;strength:string;mobility:number;method:number|null;frost:number|null;water:number|null}|null|undefined;
  if(withoutMixture(type.code)){
    if(fields.mixtureDescription && fields.mixtureDescription!==previous?.mixtureDescription)
      return fail('Для этого кода документа смесь не указывается.',400,'documentTypeId');
    // Preserve an imported designation on an ordinary edit, never copy it into a new record.
    fields.mixtureDescription=previous?.mixtureDescription??null;
  }
  if(isConcrete(type.code)){
    const old=previous?.mixtureDescription?.trim();
    const unchanged=previous&&documentTypeId===previous.documentTypeId&&
      fields.mixtureDescription===(!old||old==='-'||old==='—'?null:old);
    if(unchanged&&previous)fields.mixtureDescription=previous.mixtureDescription;
    else if(fields.mixtureDescription){
      const parsed=parseConcrete(fields.mixtureDescription,type.code==='БСМ'?'БСМ':'БСТ');
      if(parsed.phase!=='ready')return fail(parsed.error||'Уточните обозначение смеси.',400,'mixtureDescription');
      const v=parsed.values;
      fields.mixtureDescription=parsed.canonical;
      concrete={kind:v.kind,strength:v.b.replace(',','.'),mobility:Number(v.p),
        method:v.m?Number(v.m):null,frost:v.f?Number(v.f):null,water:v.w?Number(v.w):null};
    }else concrete=null;
  }
  const newReviewers=previous?reviewerIds.filter(id=>!previous.reviewerIds.includes(id)):[];
  if(newReviewers.length&&await db.user.count({where:{id:{in:newReviewers},authType:'DOMAIN',status:'ACTIVE',deletedAt:null}})!==newReviewers.length)return fail('Один из проверяющих недоступен.',409,'reviewerIds');
  const materialIds=[...new Set(materials.flatMap(x=>x.materialId&&!previous?.materials.some(m=>m.materialId===x.materialId)?[x.materialId]:[]))],manufacturerIds=[...new Set(materials.flatMap(x=>x.manufacturerId&&!previous?.materials.some(m=>m.manufacturerId===x.manufacturerId)?[x.manufacturerId]:[]))];
  if(materialIds.length&&await db.material.count({where:{id:{in:materialIds},deletedAt:null}})!==materialIds.length)return fail('Один из материалов недоступен.',409,'materials');
  if(manufacturerIds.length&&await db.labReviewCounterparty.count({where:{id:{in:manufacturerIds},isManufacturer:true,isActive:true}})!==manufacturerIds.length)return fail('Один из производителей недоступен.',409,'materials');
  return {fields,date,type,reviewerIds,materials,concrete};
}
export async function createReview(event:H3Event,db:Prisma.TransactionClient,input:ReviewCreateInput,actorId:number,previousDocumentId?:number){
  if(!Number.isSafeInteger(actorId)||actorId<1||event.context.usageActor?.id!==actorId)return fail('Не удалось подтвердить учётную запись автора.',401);
  if(previousDocumentId!==undefined){
    const previous=await db.labReviewedDocument.findFirst({where:{id:previousDocumentId,archivedAt:null},select:{objectId:true,documentTypeId:true}});
    if(!previous||previous.objectId!==input.objectId||previous.documentTypeId!==input.documentTypeId)return fail('Предыдущее рассмотрение недоступно или относится к другому объекту / коду документа.');
  }
  const {fields,date,type,reviewerIds,materials,concrete}=await validateReview(db,input,actorId,[]);
  const documentTypeId=fields.documentTypeId;
  // Atomic increment; no count()+1, no read of MAX, rollback with the document on audit failure.
  const seq=await db.labReviewSequence.update({where:{documentTypeId},data:{lastNumber:{increment:1}},select:{lastNumber:true}});
  const row=await db.labReviewedDocument.create({data:{...fields,...(concrete?{concreteSpec:{create:concrete}}:{}),...(input.additionalObjectId?{additionalObjects:{create:{objectId:input.additionalObjectId}}}:{}),...(previousDocumentId!==undefined?{previousDocumentId}:{}),incomingDate:new Date(`${date.iso}T00:00:00.000Z`),sequenceNumber:seq.lastNumber,createdById:actorId,updatedById:actorId,reviewers:{create:reviewerIds.map(userId=>({userId}))},materials:{create:materials.map((x,i)=>({...x,position:i+1}))}},select:{id:true,sequenceNumber:true}});
  await recordReview(event,db,'CREATE',previousDocumentId!==undefined?`Повторное рассмотрение РРД № ${previousDocumentId}: ${row.sequenceNumber} ${type.code}`:`Создан документ РРД: ${row.sequenceNumber} ${type.code}`,previousDocumentId!==undefined?'rrd.record.repeat.create':'rrd.record.create',row.id,{...fields,additionalObjectId:input.additionalObjectId??null,...(previousDocumentId!==undefined?{previousDocumentId}:{}),incomingDate:date.iso,sequenceNumber:row.sequenceNumber,createdById:actorId,reviewerIds,materials});
  return {...row,code:type.code};
}
