import { normalizeReviewDate } from './date';
export type ReviewOption = { id:number; name:string; code?:string };
export type ReviewLookup = 'objects'|'contracts'|'suppliers'|'contractors'|'layers'|'types'|'materials'|'manufacturers';
export const reviewLookups: readonly ReviewLookup[] = ['objects','contracts','suppliers','contractors','layers','types','materials','manufacturers'];
export type ReviewStatus = 'RECOMMENDED'|'NOT_RECOMMENDED';
export type ReviewLine = { materialId:number|null; manufacturerId:number|null };
export type ReviewCreateInput = {
  objectId:number; contractId:number|null; guaranteeLetterNumber:string|null; incomingDate:string; incomingNumber:string;
  supplierId:number|null; contractorId:number; constructionLayerId:number|null; constructionLayerText:string|null;
  mixtureDescription:string|null; documentTypeId:number; compositionNumber:string|null; status:ReviewStatus; note:string|null;
  reviewerIds:number[]; materials:ReviewLine[];
};
export function reviewCurrentYear(now=new Date()):number {
  return Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Moscow',year:'numeric'}).format(now));
}
export function parseReviewCreate(raw:unknown, year=reviewCurrentYear()):ReviewCreateInput {
  const fail=(message:string):never=>{throw new Error(message)};
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return fail('Некорректная карточка.');
  const r=raw as Record<string,unknown>;
  const allowed=['objectId','contractId','guaranteeLetterNumber','incomingDate','incomingNumber','supplierId','contractorId','constructionLayerId','constructionLayerText','mixtureDescription','documentTypeId','compositionNumber','status','note','reviewerIds','materials'];
  if(Object.keys(r).some(k=>!allowed.includes(k)))return fail('Передано недопустимое поле.');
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
  if(!Array.isArray(r.reviewerIds)||!r.reviewerIds.length||r.reviewerIds.length>100)return fail('Выберите проверяющих (не более 100).');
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
  return {objectId:id(r.objectId),contractId,guaranteeLetterNumber,incomingDate:date.display,incomingNumber:text(r.incomingNumber,'Номер входящего письма',500,true)!,supplierId:optId(r.supplierId),contractorId:id(r.contractorId),constructionLayerId,constructionLayerText,mixtureDescription:text(r.mixtureDescription,'Смесь / карта',2000),documentTypeId:id(r.documentTypeId),compositionNumber:text(r.compositionNumber,'№ состава',500),status:r.status,note:text(r.note,'Примечание',10000),reviewerIds,materials};
}

/** Repeat metadata is accepted only by the create endpoint, never by editing. */
export function parseReviewSubmission(raw:unknown, year=reviewCurrentYear()) {
  if(raw&&typeof raw==='object'&&!Array.isArray(raw)&&Object.hasOwn(raw,'previousDocumentId')) {
    const {previousDocumentId,input,...extra}=raw as Record<string,unknown>;
    if(Object.keys(extra).length||typeof previousDocumentId!=='number'||!Number.isInteger(previousDocumentId)||previousDocumentId<1||previousDocumentId>2147483647)throw Error('Некорректная ссылка на предыдущее рассмотрение.');
    return {input:parseReviewCreate(input,year),previousDocumentId};
  }
  return {input:parseReviewCreate(raw,year),previousDocumentId:undefined};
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
