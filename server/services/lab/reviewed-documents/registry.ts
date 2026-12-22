import {createError} from 'h3';
import type {Prisma} from '@prisma/client';
import {normalizeReviewDate} from '~~/shared/lab-reviewed-documents/date';
import {registryColumns,registryTextFilters,registryChoiceFields,type RegistryTextFilter,type RegistryChoiceField} from '~~/shared/lab-reviewed-documents/registry';
type Where=Prisma.LabReviewedDocumentWhereInput;
type Order=Prisma.LabReviewedDocumentOrderByWithRelationInput;
const bad=(message:string):never=>{throw createError({statusCode:400,message,data:{message}})};
export function recordId(raw:unknown):number {
  if(typeof raw!=='string'||!/^\d{1,10}$/.test(raw))return bad('Некорректный ID записи.');
  const n=Number(raw);if(n<1||n>2147483647)return bad('Некорректный ID записи.');return n;
}
function text(raw:unknown,max=200):string {if(raw===undefined||raw===null)return '';if(typeof raw!=='string'||raw.length>max||raw.includes('\0'))return bad('Некорректный параметр фильтра.');return raw.trim();}
const contains=(s:string)=>({contains:s,mode:'insensitive' as const});
function date(raw:unknown):Date|undefined {
  const s=text(raw,10);if(!s)return undefined;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s)&&!/^\d{1,2}\.\d{1,2}\.\d{4}$/.test(s))return bad('Укажите полную дату в формате ДД.ММ.ГГГГ.');
  const d=normalizeReviewDate(s.includes('-')?s.split('-').reverse().join('.'):s,0);if(!d)return bad('Некорректная дата фильтра.');return new Date(`${d.iso}T00:00:00.000Z`);
}
function fieldWhere(key:RegistryTextFilter,s:string):Where {
  const f=contains(s);
  switch(key){
    case 'basis':return {OR:[{guaranteeLetterNumber:f},{contractObject:{contract:{number:f}}}]};
    case 'object':return {OR:[{object:{name:f}},{additionalObjects:{some:{object:{name:f}}}}]};
    case 'incomingNumber':return {incomingNumber:f};
    case 'reviewers':return {OR:[{reviewers:{some:{user:{OR:[{fullName:f},{login:f}]}}}},{pendingReviewer:{name:f}}]};
    case 'supplier':return {supplier:{name:f}};
    case 'contractor':return {contractor:{name:f}};
    case 'layer':return {OR:[{constructionLayer:{name:f}},{constructionLayerText:f}]};
    case 'mixture':{const plain=s.replace(/F([₁₂])(?=\s+\d)/gi,(_,index:string)=>index==='₁'?'F1':'F2');return plain===s?{mixtureDescription:f}:{OR:[{mixtureDescription:f},{documentType:{code:'БСТ'},mixtureDescription:contains(plain)}]};}
    case 'code':return {documentType:{code:f}};
    case 'composition':return {compositionNumber:f};
    case 'materials':return {materials:{some:{material:{name:f}}}};
    case 'manufacturers':return {materials:{some:{manufacturer:{name:f}}}};
    case 'note':return {note:f};
  }
}
type Choice = {id:number}|{literal:string}|{history:number};
function parseChoice(k:RegistryChoiceField,raw:unknown):Choice|undefined {
  if(raw===undefined||raw==='')return undefined;
  if(typeof raw!=='string'||raw.includes('\0'))return bad('Некорректное значение из списка.');
  if(k==='reviewers'&&raw.startsWith('history:'))return {history:recordId(raw.slice(8))};
  if(raw.startsWith('id:')&&!['incomingNumber','mixture','composition'].includes(k))return {id:recordId(raw.slice(3))};
  if(raw.startsWith('text:')&&['basis','layer','incomingNumber','mixture','composition'].includes(k)){
    const literal=raw.slice(5);if(!literal.trim()||literal.length>2000)return bad('Некорректное значение из списка.');return {literal};
  }
  return bad('Некорректное значение из списка.');
}
function choiceWhere(k:RegistryChoiceField,c:Choice):Where {
  if('history' in c)return {pendingReviewerId:c.history};
  if('id' in c){const id=c.id;switch(k){
    case 'basis':return {contractId:id};case 'object':return {OR:[{objectId:id},{additionalObjects:{some:{objectId:id}}}]};case 'reviewers':return {reviewers:{some:{userId:id}}};
    case 'supplier':return {supplierId:id};case 'contractor':return {contractorId:id};case 'layer':return {constructionLayerId:id};case 'code':return {documentTypeId:id};
    default:return bad('Некорректное значение из списка.');
  }}
  const literal=c.literal;switch(k){
    case 'basis':return {contractId:null,guaranteeLetterNumber:literal};case 'layer':return {constructionLayerId:null,constructionLayerText:literal};
    case 'incomingNumber':return {incomingNumber:literal};case 'mixture':return {mixtureDescription:literal};case 'composition':return {compositionNumber:literal};
    default:return bad('Некорректное значение из списка.');
  }
}
export function registryQuery(q:Record<string,unknown>,fullView:boolean){
  const positive=(v:unknown,fallback:number)=>{if(v===undefined)return fallback;if(typeof v!=='string'||!/^\d+$/.test(v))return bad('Некорректная страница.');const n=Number(v);if(!Number.isSafeInteger(n)||n<1||n>100000)return bad('Некорректная страница.');return n;};
  const page=positive(q.page,1),pageSize=positive(q.pageSize,25);if(![10,25,50].includes(pageSize))return bad('Некорректный размер страницы.');
  const search=text(q.search),status=text(q.status,30),from=date(q.dateFrom),to=date(q.dateTo);
  if(from&&to&&from>to)return bad('Начальная дата позже конечной.');
  if(status&&status!=='RECOMMENDED'&&status!=='NOT_RECOMMENDED')return bad('Некорректный статус.');
  const terms:Where[]=[];
  if(status==='RECOMMENDED'||status==='NOT_RECOMMENDED')terms.push({status});
  if(from||to)terms.push({incomingDate:{...(from?{gte:from}:{}),...(to?{lte:to}:{})}});
  const fields=registryTextFilters.filter(k=>fullView||!['materials','manufacturers'].includes(k));
  // Neither text nor selected IDs may expose hidden fields through a count or export.
  if(!fullView&&(text(q.materials)||text(q.manufacturers)||q.materialsChoice!==undefined&&q.materialsChoice!==''||q.manufacturersChoice!==undefined&&q.manufacturersChoice!==''))throw createError({statusCode:403,message:'Фильтр недоступен.'});
  const choices=new Map<RegistryChoiceField,Choice>();
  for(const k of registryChoiceFields){const c=parseChoice(k,q[`${k}Choice`]);if(c){if(text(q[k]))return bad('Выберите значение из списка или введите текст, но не оба варианта.');choices.set(k,c);}}
  for(const k of fields){if(k==='materials'||k==='manufacturers')continue;const v=text(q[k]);const c=k==='note'?undefined:choices.get(k);if(c&&k!=='note')terms.push(choiceWhere(k,c));else if(v)terms.push(fieldWhere(k,v));}
  if(fullView){const m=text(q.materials),p=text(q.manufacturers),mc=choices.get('materials'),pc=choices.get('manufacturers');
    if(m||p||mc||pc)terms.push({materials:{some:{...(mc&&'id' in mc?{materialId:mc.id}:m?{material:{name:contains(m)}}:{}),...(pc&&'id' in pc?{manufacturerId:pc.id}:p?{manufacturer:{name:contains(p)}}:{})}}});}
  if(search){const alternatives=fields.map(k=>fieldWhere(k,search));
    if(/^\d{1,10}$/.test(search)&&Number(search)>0&&Number(search)<=2147483647)alternatives.push({id:Number(search)},{sequenceNumber:Number(search)});
    const d=/^\d{1,2}[./-]\d{1,2}[./-]\d{4}$/.test(search)?normalizeReviewDate(search,0):null;if(d)alternatives.push({incomingDate:new Date(`${d.iso}T00:00:00.000Z`)});
    const seq=/^(\d{1,10})\s+(.+)$/.exec(search);if(seq&&Number(seq[1])>0&&Number(seq[1])<=2147483647)alternatives.push({sequenceNumber:Number(seq[1]),documentType:{code:contains(seq[2]!)}});
    terms.push({OR:alternatives});
  }
  const sort=text(q.sort,30)||'createdAt',dir=text(q.dir,4)||'desc';
  if((dir!=='asc'&&dir!=='desc')||!registryColumns.some(c=>c.key===sort&&c.sortable))return bad('Некорректная сортировка.');
  const sortMap:Record<string,Order[]>={createdAt:[{createdAt:dir}],id:[{id:dir}],object:[{object:{name:dir}}],incomingDate:[{incomingDate:dir}],incomingNumber:[{incomingNumber:dir}],supplier:[{supplier:{name:dir}}],contractor:[{contractor:{name:dir}}],mixture:[{mixtureDescription:dir}],code:[{documentType:{code:dir}},{sequenceNumber:dir}],composition:[{compositionNumber:dir}],status:[{status:dir}],note:[{note:dir}]};
  const orderBy=[...sortMap[sort]!,...(sort==='id'?[]:[{id:'desc' as const}])];
  const where:Where={archivedAt:null,...(terms.length?{AND:terms}:{})};
  return {page,pageSize,where,orderBy,filtered:terms.length>0||sort!=='createdAt'||dir!=='desc'};
}
export function registrySelect(fullView:boolean,adminView=false){return {...(fullView&&adminView?{createdAt:true,createdBy:{select:{fullName:true,login:true}}} as const:{}),id:true,sequenceNumber:true,incomingDate:true,incomingNumber:true,status:true,guaranteeLetterNumber:true,object:{select:{name:true}},additionalObjects:{select:{object:{select:{name:true}}}},contractObject:{select:{contract:{select:{number:true}}}},documentType:{select:{code:true}},contractor:{select:{name:true}},supplier:{select:{name:true}},constructionLayer:{select:{name:true}},constructionLayerText:true,mixtureDescription:true,compositionNumber:true,note:true,_count:fullView?{select:{attachments:true}}:false,materials:fullView?{orderBy:{position:'asc' as const},select:{position:true,material:{select:{name:true}},manufacturer:{select:{name:true}}}}:false,pendingReviewer:{select:{name:true}},reviewers:{select:{user:{select:{fullName:true,login:true}}}}} as const;}
export function registryRow<T extends {incomingDate:Date;object:{name:string};additionalObjects?:{object:{name:string}}[]}>(r:T){
  const {additionalObjects,...rest}=r;
  const object=additionalObjects?.length?{...r.object,name:[r.object.name,...additionalObjects.map(x=>x.object.name)].join('\n')}:r.object;
  return {...rest,object,incomingDate:r.incomingDate.toISOString().slice(0,10)};
}
