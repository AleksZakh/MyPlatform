/** Display-only table configuration. No record data is persisted in the browser. */
export const registryColumns = [
  {key:'id',label:'ID',width:68},
  {key:'basis',label:'№ Договора / гарантийного письма',width:210},
  {key:'object',label:'Наименование объекта',width:290},
  {key:'incomingDate',label:'Дата Входящего письма / задачи ОТД',width:158},
  {key:'incomingNumber',label:'№ Входящего письма / задачи ОТД',width:170},
  {key:'reviewers',label:'Исполнитель',width:180},
  {key:'supplier',label:'Поставщик смеси',width:180},
  {key:'contractor',label:'Подрядчик',width:180},
  {key:'layer',label:'Слой / конструктив',width:180},
  {key:'mixture',label:'Смесь / карта',width:180},
  {key:'code',label:'Код документа / сверка',width:130},
  {key:'composition',label:'№ Состава',width:145},
  {key:'materials',label:'Материал',width:210,restricted:true},
  {key:'manufacturers',label:'Производитель',width:210,restricted:true},
  {key:'status',label:'Результат рассмотрения',width:155},
  {key:'note',label:'Примечание',width:220},
  {key:'attachments',label:'Вложения / ссылки',width:140,restricted:true},
  {key:'author',label:'Автор записи',width:185,adminOnly:true},
  {key:'createdAt',label:'Дата создания записи',width:165,adminOnly:true},
] as const;
export type RegistryColumnKey = typeof registryColumns[number]['key'];
export type RegistryLayout = {key:RegistryColumnKey;width:number;visible:boolean}[];
export type RegistryRow = {id:number;createdBy?:{fullName:string|null;login:string|null};createdAt?:string;_count?:{attachments:number};version?:number;previousDocumentId?:number|null;sequenceNumber:number;incomingDate:string;incomingNumber:string;status:string;guaranteeLetterNumber:string|null;object:{name:string};contractObject:{contract:{number:string}}|null;documentType:{code:string};contractor:{name:string};supplier:{name:string}|null;constructionLayer:{name:string}|null;constructionLayerText:string|null;mixtureDescription:string|null;compositionNumber:string|null;note:string|null;materials?:{position:number;material:{name:string}|null;manufacturer:{name:string}|null}[];pendingReviewer?:{name:string}|null;reviewers:{user:{fullName:string|null;login:string|null}}[]};
export const registryTextFilters = ['basis','object','incomingNumber','reviewers','supplier','contractor','layer','mixture','code','composition','materials','manufacturers','note'] as const;
export type RegistryTextFilter = typeof registryTextFilters[number];
export type RegistryFilters = {materialIds?:string;search:string;status:string;dateFrom:string;dateTo:string} & Record<RegistryTextFilter,string>;
/** Selected values use stable IDs for references and literal values for free-text columns. */
export const registryChoiceFields = ['basis','object','incomingNumber','reviewers','supplier','contractor','layer','mixture','code','composition','materials','manufacturers'] as const;
export type RegistryChoiceField = typeof registryChoiceFields[number];
export type RegistryFilterOption = {value:string;label:string;group?:string};
export type RegistryChoices = Partial<Record<RegistryChoiceField,string>>;
export type RegistryFilterQuery = RegistryFilters & Partial<Record<`${RegistryChoiceField}Choice`,string>>;
export function registryFilterQuery(filters:RegistryFilters,choices:RegistryChoices,fullView:boolean):RegistryFilterQuery {
  const result:RegistryFilterQuery={...filters};
  if(!fullView)delete result.materialIds;
  for(const k of registryChoiceFields){
    if(!fullView&&(k==='materials'||k==='manufacturers')){result[k]='';continue;}
    if(choices[k]){result[k]='';result[`${k}Choice`]=choices[k];}
  }
  return result;
}
export function emptyRegistryFilters():RegistryFilters {return {search:'',status:'',dateFrom:'',dateTo:'',basis:'',object:'',incomingNumber:'',reviewers:'',supplier:'',contractor:'',layer:'',mixture:'',code:'',composition:'',materials:'',manufacturers:'',note:''};}
export function availableRegistryColumns(fullView:boolean,adminView=false){return registryColumns.filter(c=>(fullView||!('restricted' in c))&&((fullView&&adminView)||!('adminOnly' in c)));}
// Only the screen combines the two component columns. Excel retains the full paired data.
export function registryTableColumns(fullView:boolean,adminView=false) {
  return availableRegistryColumns(fullView,adminView).filter(c => c.key !== 'id' && c.key !== 'manufacturers');
}
export function normalizeRegistryLayout(raw:unknown,fullView:boolean,adminView=false):RegistryLayout {
  const available=registryTableColumns(fullView,adminView),seen=new Set<string>(),result:RegistryLayout=[];
  const entries=Array.isArray(raw) ? raw.slice(0,registryColumns.length).filter(x=>x && typeof x==='object') : [];
  const material=entries.find(c=>c.key==='materials'), maker=entries.find(c=>c.key==='manufacturers');
  // Reuse the old material position and width, or the manufacturer slot if that was the only one shown.
  const combined=material && (material.visible!==false || !maker || maker.visible===false) ? material : maker;
  for(const item of entries){
    if((item.key==='materials'||item.key==='manufacturers') && item!==combined)continue;
    const key=item.key==='manufacturers'?'materials':item.key;
    const c=available.find(x=>x.key===key);
    if(!c||seen.has(c.key))continue;
    seen.add(c.key);
    const width=typeof item.width==='number'&&Number.isFinite(item.width)?Math.max(60,Math.min(800,Math.round(item.width))):c.width;
    result.push({key:c.key,width,visible:item.visible!==false});
  }
  for(const c of available)if(!seen.has(c.key))result.push({key:c.key,width:c.width,visible:true});
  // An old layout could contain only ID. Keep an entry point to the card.
  if(!result.some(c=>c.visible))result.find(c=>c.key==='code')!.visible=true;
  return result;
}

/** Apply a header drag to visible slots only. A stale event cannot add or duplicate a column. */
export function reorderVisibleRegistryColumns(layout:RegistryLayout, keys:RegistryColumnKey[]):RegistryLayout {
  const visible=new Map(layout.filter(c=>c.visible).map(c=>[c.key,c]));
  if(keys.length!==visible.size || new Set(keys).size!==keys.length || keys.some(k=>!visible.has(k)))return layout;
  let index=0;
  const next=layout.map(c=>c.visible ? visible.get(keys[index++]!)! : c);
  return next.every((c,i)=>c===layout[i])?layout:next;
}

type ComponentLine = NonNullable<RegistryRow['materials']>[number];
export function registryComponents(row:RegistryRow) {
  const entries:ComponentLine[]=(row.materials??[]).filter(m=>m.material || m.manufacturer);
  return {entries,count:entries.filter(m=>m.material).length};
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

/** Only format values at the point of display. Preserve historical names, identifiers and logins. */
export function shortName(value?:string|null):string {
  const name = value?.trim().replace(/\s+/gu,' ') || '—'
  if (/[,;\n]/.test(name)) return name.split(/[,;\n]\s*/).filter(Boolean).map(shortName).join(', ')
  const parts=name.replace(/\.(?=\p{L})/gu,'. ').split(' ')
  const isWord=(v:string)=>/^[\p{L}’'-]+\.?$/u.test(v)
  if(parts.length<2 || parts.length>3 || !parts.every(isWord)) return name
  if(parts[0]!.replace('.','').length===1 && parts.at(-1)!.length>2) parts.unshift(parts.pop()!)
  return parts[0]+' '+parts.slice(1).map(x=>x[0]!.toLocaleUpperCase('ru')+'.').join('')
}
export function reviewerNames(r: Pick<RegistryRow,'pendingReviewer'|'reviewers'>) {
  return r.pendingReviewer?.name ? shortName(r.pendingReviewer.name)
    : r.reviewers.map(x=>shortName(x.user.fullName||x.user.login)).join(', ') || '—'
}
export const emptySupplierNames=['','-','—','–','−']
export function supplierName(r:Pick<RegistryRow,'supplier'|'contractor'>) {
  const name=r.supplier?.name?.trim()||''
  return emptySupplierNames.includes(name) ? r.contractor.name : name
}
