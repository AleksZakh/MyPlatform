/** Display-only table configuration. No record data is persisted in the browser. */
export const registryColumns = [
  {key:'id',label:'ID',width:68,sortable:true},
  {key:'basis',label:'Договор / гарантийное письмо',width:210,sortable:false},
  {key:'object',label:'Объект',width:290,sortable:true},
  {key:'incomingDate',label:'Дата входящего письма / задачи ОТД',width:158,sortable:true},
  {key:'incomingNumber',label:'№ входящего письма / задачи ОТД',width:170,sortable:true},
  {key:'reviewers',label:'Проверил',width:180,sortable:false},
  {key:'supplier',label:'Поставщик смеси',width:180,sortable:true},
  {key:'contractor',label:'Подрядчик',width:180,sortable:true},
  {key:'layer',label:'Слой / конструктив',width:180,sortable:false},
  {key:'mixture',label:'Смесь / карта',width:180,sortable:true},
  {key:'code',label:'Код документа / сверка',width:130,sortable:true},
  {key:'composition',label:'№ состава',width:145,sortable:true},
  {key:'materials',label:'Материал',width:210,sortable:false,restricted:true},
  {key:'manufacturers',label:'Производитель',width:210,sortable:false,restricted:true},
  {key:'status',label:'Статус рассмотрения',width:155,sortable:true},
  {key:'note',label:'Примечание',width:220,sortable:true},
  {key:'attachments',label:'Вложения / ссылки',width:140,sortable:false,restricted:true},
  {key:'author',label:'Автор записи',width:185,sortable:false,adminOnly:true},
  {key:'createdAt',label:'Дата создания записи',width:165,sortable:false,adminOnly:true},
] as const;
export type RegistryColumnKey = typeof registryColumns[number]['key'];
export type RegistryLayout = {key:RegistryColumnKey;width:number;visible:boolean}[];
export type RegistryRow = {id:number;createdBy?:{fullName:string|null;login:string|null};createdAt?:string;_count?:{attachments:number};version?:number;previousDocumentId?:number|null;sequenceNumber:number;incomingDate:string;incomingNumber:string;status:string;guaranteeLetterNumber:string|null;object:{name:string};contractObject:{contract:{number:string}}|null;documentType:{code:string};contractor:{name:string};supplier:{name:string}|null;constructionLayer:{name:string}|null;constructionLayerText:string|null;mixtureDescription:string|null;compositionNumber:string|null;note:string|null;materials?:{position:number;material:{name:string}|null;manufacturer:{name:string}|null}[];pendingReviewer?:{name:string}|null;reviewers:{user:{fullName:string|null;login:string|null}}[]};
export const registryTextFilters = ['basis','object','incomingNumber','reviewers','supplier','contractor','layer','mixture','code','composition','materials','manufacturers','note'] as const;
export type RegistryTextFilter = typeof registryTextFilters[number];
export type RegistryFilters = {search:string;status:string;dateFrom:string;dateTo:string} & Record<RegistryTextFilter,string>;
/** Selected values use stable IDs for references and literal values for free-text columns. */
export const registryChoiceFields = ['basis','object','incomingNumber','reviewers','supplier','contractor','layer','mixture','code','composition','materials','manufacturers'] as const;
export type RegistryChoiceField = typeof registryChoiceFields[number];
export type RegistryFilterOption = {value:string;label:string};
export type RegistryChoices = Partial<Record<RegistryChoiceField,string>>;
export type RegistryFilterQuery = RegistryFilters & Partial<Record<`${RegistryChoiceField}Choice`,string>>;
export function registryFilterQuery(filters:RegistryFilters,choices:RegistryChoices,fullView:boolean):RegistryFilterQuery {
  const result:RegistryFilterQuery={...filters};
  for(const k of registryChoiceFields){
    if(!fullView&&(k==='materials'||k==='manufacturers')){result[k]='';continue;}
    if(choices[k]){result[k]='';result[`${k}Choice`]=choices[k];}
  }
  return result;
}
export function emptyRegistryFilters():RegistryFilters {return {search:'',status:'',dateFrom:'',dateTo:'',basis:'',object:'',incomingNumber:'',reviewers:'',supplier:'',contractor:'',layer:'',mixture:'',code:'',composition:'',materials:'',manufacturers:'',note:''};}
export function availableRegistryColumns(fullView:boolean,adminView=false){return registryColumns.filter(c=>(fullView||!('restricted' in c))&&((fullView&&adminView)||!('adminOnly' in c)));}
export function normalizeRegistryLayout(raw:unknown,fullView:boolean,adminView=false):RegistryLayout {
  const available=availableRegistryColumns(fullView,adminView),seen=new Set<string>(),result:RegistryLayout=[];
  if(Array.isArray(raw))for(const item of raw.slice(0,registryColumns.length)){
    if(!item||typeof item!=='object')continue;
    const c=available.find(x=>x.key===item.key);if(!c||seen.has(c.key))continue;seen.add(c.key);
    const w=typeof item.width==='number'&&Number.isFinite(item.width)?Math.max(60,Math.min(800,Math.round(item.width))):c.width;
    result.push({key:c.key,width:w,visible:c.key==='id'||item.visible!==false});
  }
  for(const c of available)if(!seen.has(c.key))result.push({key:c.key,width:c.width,visible:true});
  return result;
}

/** Move a column as a unit; retain its width and visibility. */
export function reorderRegistryLayout(layout:RegistryLayout,source:RegistryColumnKey,target:RegistryColumnKey,after:boolean):RegistryLayout {
  const from=layout.findIndex(c=>c.key===source),to=layout.findIndex(c=>c.key===target);
  if(from<0||to<0||from===to)return layout;
  const next=[...layout];const [item]=next.splice(from,1);
  const index=next.findIndex(c=>c.key===target)+(after?1:0);next.splice(index,0,item!);return next;
}

/** Read-only typography, without guessing the method in historical compact values. */
export function displayRegistryMixture(code:string,value:string|null):string {
  if(!value)return '—';
  return (code==='БСТ'||code==='БСМ')?value.replace(/F([12])(?=\s+\d)/gi,(_,index:string)=>index==='1'?'F₁':'F₂'):value;
}

export function formatRegistryCreatedAt(value?:string):string{if(!value||!Number.isFinite(Date.parse(value)))return '—';const d=new Date(value);return new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'2-digit',month:'2-digit',year:'numeric'}).format(d)+' '+new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(d);}
