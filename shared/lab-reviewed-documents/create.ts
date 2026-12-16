import { normalizeReviewDate } from './date';
export type ReviewOption = { id:number; name:string; code?:string; hint?:string };
export type ReviewLookup = 'objects'|'contracts'|'suppliers'|'contractors'|'layers'|'types'|'materials'|'manufacturers';
export const reviewLookups: readonly ReviewLookup[] = ['objects','contracts','suppliers','contractors','layers','types','materials','manufacturers'];
export type ReviewStatus = 'RECOMMENDED'|'NOT_RECOMMENDED';
export type ReviewLine = { materialId:number|null; manufacturerId:number|null };
export type ReviewCreateInput = {
  objectId:number; additionalObjectId?:number|null; contractId:number|null; guaranteeLetterNumber:string|null; incomingDate:string; incomingNumber:string;
  supplierId:number|null; contractorId:number; constructionLayerId:number|null; constructionLayerText:string|null;
  mixtureDescription:string|null; documentTypeId:number; compositionNumber:string|null; status:ReviewStatus; note:string|null;
  reviewerIds:number[]; materials:ReviewLine[];
};
export function reviewCurrentYear(now=new Date()):number {
  return Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Moscow',year:'numeric'}).format(now));
}
/** Stable field keys are used by the form and by server-side validation errors. */
export type ReviewField = keyof ReviewCreateInput | 'attachments';
export type ReviewFieldErrors = Partial<Record<ReviewField,string>>;
export type ReviewFormContext = {autoReviewer?:boolean;basis?:'none'|'contract'|'letter';layerMode?:'none'|'dictionary'|'text';documentCode?:string;allowUnchangedMixture?:boolean};
export function collectReviewFieldErrors(r:Record<string,unknown>,year=reviewCurrentYear(),context:ReviewFormContext={}):ReviewFieldErrors {
  const errors:ReviewFieldErrors={};
  const id=(v:unknown)=>typeof v==='number'&&Number.isInteger(v)&&v>0&&v<=2147483647;
  const blank=(v:unknown)=>v==null||typeof v==='string'&&['','-','—'].includes(v.trim());
  const text=(key:ReviewField,max:number,label:string,required=false)=>{
    const v=r[key];
    if(v!=null&&(typeof v!=='string'||v.length>max||/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(v))){errors[key]=`Проверьте поле «${label}» (до ${max} символов).`;return;}
    if(blank(v)&&required)errors[key]=`Заполните поле «${label}».`;
  };
  if(!id(r.objectId))errors.objectId='Выберите объект.';
  if(r.additionalObjectId!=null&&(!id(r.additionalObjectId)||r.additionalObjectId===r.objectId))
    errors.additionalObjectId='Выберите другой объект или очистите поле.';
  if(context.basis==='contract'&&!id(r.contractId)||r.contractId!=null&&!id(r.contractId))errors.contractId='Выберите договор.';
  text('guaranteeLetterNumber',500,'Номер гарантийного письма',context.basis==='letter');
  if(id(r.contractId)&&!blank(r.guaranteeLetterNumber))errors.guaranteeLetterNumber='Укажите только одно основание рассмотрения.';
  if(typeof r.incomingDate!=='string'||!normalizeReviewDate(r.incomingDate,year))errors.incomingDate='Укажите корректную дату входящего письма.';
  text('incomingNumber',500,'Номер входящего письма',true);
  if(!context.autoReviewer&&(!Array.isArray(r.reviewerIds)||!r.reviewerIds.length||r.reviewerIds.length>100||!r.reviewerIds.every(id)))errors.reviewerIds='Выберите проверяющих (не более 100).';
  if(!id(r.contractorId))errors.contractorId='Выберите подрядчика.';
  if(r.supplierId!=null&&!id(r.supplierId))errors.supplierId='Выберите поставщика.';
  if(context.layerMode==='dictionary'&&!id(r.constructionLayerId)||r.constructionLayerId!=null&&!id(r.constructionLayerId))errors.constructionLayerId='Выберите конструктив.';
  text('constructionLayerText',2000,'Слой / конструктив',context.layerMode==='text');
  if(id(r.constructionLayerId)&&!blank(r.constructionLayerText))errors.constructionLayerText='Выберите конструктив или введите текст, но не оба варианта.';
  if(!id(r.documentTypeId))errors.documentTypeId='Выберите код документа.';
  text('mixtureDescription',2000,'Смесь / карта');
  if(context.documentCode==='БСТ'&&!context.allowUnchangedMixture&&!blank(r.mixtureDescription)&&typeof r.mixtureDescription==='string'&&!normalizeReviewBst(r.mixtureDescription))errors.mixtureDescription='Для БСТ укажите В, П, метод F1 или F2 и марку через пробел, W. Например: В25 П4 F1 300 W8.';
  text('compositionNumber',500,'№ состава');text('note',10000,'Примечание');
  if(r.status!=='RECOMMENDED'&&r.status!=='NOT_RECOMMENDED')errors.status='Выберите результат рассмотрения.';
  if(!Array.isArray(r.materials)||r.materials.length>200)errors.materials='Некорректный список материалов (технический предел 200 строк).';
  else if(r.materials.some(v=>!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!['materialId','manufacturerId'].includes(k))||v.materialId!=null&&!id(v.materialId)||v.manufacturerId!=null&&!id(v.manufacturerId)))errors.materials='Проверьте материал и производителя в строках состава.';
  else if(r.status==='NOT_RECOMMENDED'&&r.materials.filter(v=>v.materialId!=null||v.manufacturerId!=null).length>1)errors.materials='Для нерекомендованного документа оставьте не более одной заполненной строки состава.';
  return errors;
}
export function reviewValidationData(e:unknown):{message:string;fieldErrors?:ReviewFieldErrors}{
  const message=e instanceof Error?e.message:'Некорректная карточка.';
  const fieldErrors=(e as {fieldErrors?:ReviewFieldErrors}|null)?.fieldErrors;
  return {message,...(fieldErrors?{fieldErrors}:{})};
}

export function parseReviewCreate(raw:unknown, year=reviewCurrentYear(), sessionUserId?:number,preserveHistorical=false):ReviewCreateInput {
  const fail=(message:string):never=>{throw new Error(message)};
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return fail('Некорректная карточка.');
  // Old clients may still send a selection. Only an authenticated server argument sets the reviewer for creation.
  const r:Record<string,unknown>=sessionUserId===undefined ? raw as Record<string,unknown> : {...raw,reviewerIds:[sessionUserId]};
  const allowed=['objectId','additionalObjectId','contractId','guaranteeLetterNumber','incomingDate','incomingNumber','supplierId','contractorId','constructionLayerId','constructionLayerText','mixtureDescription','documentTypeId','compositionNumber','status','note','reviewerIds','materials'];
  if(Object.keys(r).some(k=>!allowed.includes(k)))return fail('Передано недопустимое поле.');
  // Only PATCH may submit an empty list. The transaction checks the stored history.
  const keep=preserveHistorical&&Array.isArray(r.reviewerIds)&&r.reviewerIds.length===0;
  const fieldErrors=collectReviewFieldErrors(r,year,{autoReviewer:keep});
  if(Object.keys(fieldErrors).length)throw Object.assign(new Error(Object.values(fieldErrors)[0]),{fieldErrors});
  const id=(v:unknown):number=>typeof v==='number'&&Number.isInteger(v)&&v>0&&v<=2147483647?v:fail('Выберите позицию справочника.');
  const optId=(v:unknown)=>v==null?null:id(v);
  const text=(v:unknown,label:string,max:number,required=false):string|null=>{
    if(v==null&&!required)return null;
    if(typeof v!=='string'||v.length>max||/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(v))return fail(`Проверьте поле «${label}».`);
    const t=v.trim();if(!t||t==='-'||t==='—'){if(required)return fail(`Заполните поле «${label}».`);return null;}return t;
  };
  const date=typeof r.incomingDate==='string'?normalizeReviewDate(r.incomingDate,year):null;
  if(!date)return fail('Укажите корректную дату входящего письма.');
  if(r.status!=='RECOMMENDED'&&r.status!=='NOT_RECOMMENDED')return fail('Выберите результат рассмотрения.');
  if(!Array.isArray(r.reviewerIds)||(!keep&&!r.reviewerIds.length)||r.reviewerIds.length>100)return fail('Выберите проверяющих (не более 100).');
  const reviewerIds=[...new Set(r.reviewerIds.map(id))];
  if(!Array.isArray(r.materials)||r.materials.length>200)return fail('Некорректный список материалов (технический предел 200 строк).');
  const materials=r.materials.map((v:unknown):ReviewLine=>{
    if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!['materialId','manufacturerId'].includes(k)))return fail('Некорректная строка состава.');
    const line=v as Record<string,unknown>;return {materialId:optId(line.materialId),manufacturerId:optId(line.manufacturerId)};
  }).filter(x=>x.materialId!==null||x.manufacturerId!==null);
  if(r.status==='NOT_RECOMMENDED'&&materials.length>1)return fail('Дополнительные строки состава предусмотрены для рекомендованных документов.');
  const contractId=optId(r.contractId),guaranteeLetterNumber=text(r.guaranteeLetterNumber,'Гарантийное письмо',500);
  if(contractId&&guaranteeLetterNumber)return fail('Укажите только одно основание рассмотрения.');
  const constructionLayerId=optId(r.constructionLayerId),constructionLayerText=text(r.constructionLayerText,'Слой / конструктив',2000);
  if(constructionLayerId&&constructionLayerText)return fail('Выберите конструктив или введите текст, но не оба варианта.');
  return {objectId:id(r.objectId),...(Object.hasOwn(r,'additionalObjectId')?{additionalObjectId:optId(r.additionalObjectId)}:{}),contractId,guaranteeLetterNumber,incomingDate:date.display,incomingNumber:text(r.incomingNumber,'Номер входящего письма',500,true)!,supplierId:optId(r.supplierId),contractorId:id(r.contractorId),constructionLayerId,constructionLayerText,mixtureDescription:text(r.mixtureDescription,'Смесь / карта',2000),documentTypeId:id(r.documentTypeId),compositionNumber:text(r.compositionNumber,'№ состава',500),status:r.status,note:text(r.note,'Примечание',10000),reviewerIds,materials};
}

/** Repeat metadata is accepted only by the create endpoint, never by editing. */
export function parseReviewSubmission(raw:unknown, year=reviewCurrentYear(), sessionUserId?:number) {
  if(raw&&typeof raw==='object'&&!Array.isArray(raw)&&Object.hasOwn(raw,'previousDocumentId')) {
    const {previousDocumentId,input,...extra}=raw as Record<string,unknown>;
    if(Object.keys(extra).length||typeof previousDocumentId!=='number'||!Number.isInteger(previousDocumentId)||previousDocumentId<1||previousDocumentId>2147483647)throw Error('Некорректная ссылка на предыдущее рассмотрение.');
    return {input:parseReviewCreate(input,year,sessionUserId),previousDocumentId};
  }
  return {input:parseReviewCreate(raw,year,sessionUserId),previousDocumentId:undefined};
}

/** Method and grade are separate: require a space after a plain 1/2, or an explicit subscript. */
export function normalizeReviewBst(raw:string):string|null {
  const source=raw.trim().toUpperCase().replace(/^БСТ\s+/, '').replace(/,/g,'.');
  const tokens=source.match(/(?:[BВ]\s*\d+(?:\.\d+)?|[PП]\s*\d+|F\s*(?:[12]\s+\d+|[₁₂]\s*\d+)|W\s*\d+)/g)||[];
  if(tokens.length!==4||tokens.join('').replace(/\s/g,'')!==source.replace(/\s/g,''))return null;
  const parts:Record<string,string>={};
  for(const token of tokens){
    const compact=token.replace(/\s/g,'');
    const key=compact[0]!.replace('B','В').replace('P','П');
    if(parts[key])return null;
    if(key==='F'){
      const method=compact[1]!.replace('₁','1').replace('₂','2');
      parts[key]=`F${method} ${compact.slice(2)}`;
    }else parts[key]=key+compact.slice(1).replace('.',',');
  }
  return ['В','П','F','W'].every(k=>parts[k])?['В','П','F','W'].map(k=>parts[k]).join(' '):null;
}
