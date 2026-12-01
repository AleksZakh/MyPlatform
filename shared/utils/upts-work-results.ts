import type {CompletionPolicy,CompletionRequirement} from '../types/upts-completion';
import type {UptsWorkMeta} from '../types/upts-object';
export const UPTS_DOCUMENT_TYPES=['Выписка из ЕГРН','Чертёж','Схема','Приостановка/отказ Росреестра','Отчёт','Межевой план','Технический план','КУВД','Результаты измерений','Акт обследования','Акт выполненных работ','Подписанный комплект','XML-схема','Итоговый документ','Иное'] as const;
export type WorkResultRequirement=CompletionRequirement;
const norm=(s:string)=>s.toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/\s+/g,' ').trim();
/** Explicit rules for the result names in the UPTS library. Unrecognised results require text. */
export function workResultRequirements(expected=''):WorkResultRequirement[]{
 const value=norm(expected),rules:WorkResultRequirement[]=[];
 if(value.includes('кувд'))rules.push({key:'kuvd',label:'№ КУВД и дата КУВД',field:'kuvdEntries'});
 if(value.includes('выписк'))rules.push({key:'extract',label:'Выписка из ЕГРН',documents:['Выписка из ЕГРН']});
 if(rules.length)return rules;
 if(value.includes('xml'))return [{key:'xml',label:'XML-схема',documents:['XML-схема']}];
 if(value.includes('схем'))return [{key:'scheme',label:'Схема или чертёж',documents:['Схема','Чертёж']}];
 if(value==='мп'||value.includes('межевой план'))return [{key:'mp',label:'Межевой план',documents:['Межевой план']}];
 if(value==='тп'||value.includes('технический план'))return [{key:'tp',label:'Технический план',documents:['Технический план']}];
 if(value.includes('акт обследования'))return [{key:'inspection',label:'Акт обследования',documents:['Акт обследования']}];
 if(value.includes('акт выполненных'))return [{key:'act',label:'Акт выполненных работ',documents:['Акт выполненных работ']}];
 if(value.includes('комплект'))return [{key:'package',label:'Подписанный комплект',documents:['Подписанный комплект']}];
 if(value.includes('отчет'))return [{key:'report',label:'Отчёт',documents:['Отчёт']}];
 if(value.includes('измерени'))return [{key:'measurement',label:'Результаты измерений: текст или документ',field:'resultText',documents:['Результаты измерений']}];
 if(value.includes('распоряжени'))return [{key:'order',label:'№ распоряжения',field:'resultText'}];
 return [{key:'result',label:expected||'Результат работы: текст или итоговый документ',field:'resultText',...(!expected?{documents:['Итоговый документ']}: {})}];
}
export function effectiveCompletionPolicy(meta:UptsWorkMeta):CompletionPolicy {
 return meta.completionPolicy || {version:1,mode:'ALL',requirements:workResultRequirements(meta.expectedResult),targetStatus:'DONE',reviewerId:null};
}
export type ResultDocument=string|null|{documentType:string|null;documentDate?:string|Date|null};
export function evaluateWorkResult(meta:UptsWorkMeta,documents:ResultDocument[]){
 const policy=effectiveCompletionPolicy(meta);
 const checks=policy.requirements.map(r=>{
  const parts:boolean[]=[];
  if(r.field==='resultText')parts.push(!!meta.resultText?.trim());
  if(r.field==='textValues')parts.push(!!(meta.textValues&&Object.hasOwn(meta.textValues,r.key)&&meta.textValues[r.key]?.trim()));
  if(r.field==='kuvdEntries')parts.push(!!meta.kuvdEntries?.some(e=>e.number.trim()&&e.date));
  if(r.documents)parts.push(documents.some(file=>{
   const type=typeof file==='string'?file:file?.documentType;
   return (r.documents!.length===0||r.documents!.includes(type||'')) &&
    (!r.documentDate || (!!file && typeof file==='object' && !!file.documentDate));
  }));
  return {...r,done:parts.length>0&&(r.combination==='ALL'?parts.every(Boolean):parts.some(Boolean))};
 });
 return {complete:checks.length>0&&(policy.mode==='ANY'?checks.some(r=>r.done):checks.every(r=>r.done)),checks};
}
export function workResultInstructions(value:string|UptsWorkMeta=''){
 const policy=effectiveCompletionPolicy(typeof value==='string'?{expectedResult:value}:value);
 const actions=policy.requirements.map(r=>{
  const parts:string[]=[];
  if(r.field==='kuvdEntries')parts.push('укажите номер и дату КУВД');
  else if(r.field)parts.push('заполните поле «'+r.label+'»');
  if(r.documents)parts.push('загрузите '+(r.documents.length?'документ типа '+r.documents.map(t=>'«'+t+'»').join(' или '):'документ любого типа')+(r.documentDate?' с заполненной датой документа':''));
  return parts.join(r.combination==='ALL'?' и ':' или ');
 });
 const target=policy.targetStatus==='REVIEW'?'«На проверке»'+(policy.reviewerName?' — '+policy.reviewerName:''):'«Выполнена»';
 return 'Для перехода в статус '+target+' '+(policy.mode==='ALL'?'выполните все условия: ':'выполните хотя бы одно условие: ')+actions.join('; ')+'. Текст сохраните кнопкой «Сохранить»; документы учитываются после успешной загрузки.';
}
