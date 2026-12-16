import {parseReviewCreate,type ReviewCreateInput,type ReviewOption} from './create';
export type ReviewEditSnapshot = {historicalName?:string|null;id:number;version:number;sequenceNumber:number;input:ReviewCreateInput;additionalObject?:ReviewOption|null;object:ReviewOption;contract:ReviewOption|null;supplier:ReviewOption|null;contractor:ReviewOption;layer:ReviewOption|null;type:ReviewOption;reviewers:ReviewOption[];lines:{material:ReviewOption|null;manufacturer:ReviewOption|null}[]};
export function parseVersion(v:unknown):number {
  if(typeof v!=='number'||!Number.isInteger(v)||v<1||v>=2147483647)throw Error('Некорректная версия записи. Откройте карточку заново.');
  return v;
}
export function parseReviewEdit(raw:unknown){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Некорректная карточка.');
  const {version,input,...extra}=raw as Record<string,unknown>;
  if(Object.keys(extra).length)throw Error('Передано недопустимое поле.');
  return {version:parseVersion(version),input:parseReviewCreate(input,undefined,undefined,true)};
}
export function parseReviewArchive(raw:unknown){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Некорректный запрос.');
  const {version,...extra}=raw as Record<string,unknown>;
  if(Object.keys(extra).length)throw Error('Передано недопустимое поле.');
  return {version:parseVersion(version)};
}
