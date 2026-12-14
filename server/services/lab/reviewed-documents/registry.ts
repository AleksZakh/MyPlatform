import {createError} from 'h3';
import type {Prisma} from '@prisma/client';
import {normalizeReviewDate} from '~~/shared/lab-reviewed-documents/date';
import {registryColumns,registryTextFilters,type RegistryTextFilter} from '~~/shared/lab-reviewed-documents/registry';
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
    case 'object':return {object:{name:f}};
    case 'incomingNumber':return {incomingNumber:f};
    case 'reviewers':return {reviewers:{some:{user:{OR:[{fullName:f},{login:f}]}}}};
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
  // Do not allow even a count/timing inference on hidden material fields.
  if(!fullView&&(text(q.materials)||text(q.manufacturers)))throw createError({statusCode:403,message:'Фильтр недоступен.'});
  for(const k of fields){if(k==='materials'||k==='manufacturers')continue;const v=text(q[k]);if(v)terms.push(fieldWhere(k,v));}
  if(fullView){const m=text(q.materials),p=text(q.manufacturers);if(m||p)terms.push({materials:{some:{...(m?{material:{name:contains(m)}}:{}),...(p?{manufacturer:{name:contains(p)}}:{})}}});}
  if(search){const alternatives=fields.map(k=>fieldWhere(k,search));
    if(/^\d{1,10}$/.test(search)&&Number(search)>0&&Number(search)<=2147483647)alternatives.push({id:Number(search)},{sequenceNumber:Number(search)});
    const d=/^\d{1,2}[./-]\d{1,2}[./-]\d{4}$/.test(search)?normalizeReviewDate(search,0):null;if(d)alternatives.push({incomingDate:new Date(`${d.iso}T00:00:00.000Z`)});
    const seq=/^(\d{1,10})\s+(.+)$/.exec(search);if(seq&&Number(seq[1])>0&&Number(seq[1])<=2147483647)alternatives.push({sequenceNumber:Number(seq[1]),documentType:{code:contains(seq[2]!)}});
    terms.push({OR:alternatives});
  }
  const sort=text(q.sort,30)||'id',dir=text(q.dir,4)||'desc';
  if((dir!=='asc'&&dir!=='desc')||!registryColumns.some(c=>c.key===sort&&c.sortable))return bad('Некорректная сортировка.');
  const sortMap:Record<string,Order[]>={id:[{id:dir}],object:[{object:{name:dir}}],incomingDate:[{incomingDate:dir}],incomingNumber:[{incomingNumber:dir}],supplier:[{supplier:{name:dir}}],contractor:[{contractor:{name:dir}}],mixture:[{mixtureDescription:dir}],code:[{documentType:{code:dir}},{sequenceNumber:dir}],composition:[{compositionNumber:dir}],status:[{status:dir}],note:[{note:dir}]};
  const orderBy=[...sortMap[sort]!,...(sort==='id'?[]:[{id:'desc' as const}])];
  const where:Where={archivedAt:null,...(terms.length?{AND:terms}:{})};
  return {page,pageSize,where,orderBy,filtered:terms.length>0||sort!=='id'||dir!=='desc'};
}
export function registrySelect(fullView:boolean,adminView=false){return {...(fullView&&adminView?{createdAt:true,createdBy:{select:{fullName:true,login:true}}} as const:{}),id:true,sequenceNumber:true,incomingDate:true,incomingNumber:true,status:true,guaranteeLetterNumber:true,object:{select:{name:true}},contractObject:{select:{contract:{select:{number:true}}}},documentType:{select:{code:true}},contractor:{select:{name:true}},supplier:{select:{name:true}},constructionLayer:{select:{name:true}},constructionLayerText:true,mixtureDescription:true,compositionNumber:true,note:true,_count:fullView?{select:{attachments:true}}:false,materials:fullView?{orderBy:{position:'asc'},select:{position:true,material:{select:{name:true}},manufacturer:{select:{name:true}}}}:false,reviewers:{select:{user:{select:{fullName:true,login:true}}}}} as const;}
export function registryRow<T extends {incomingDate:Date}>(r:T){return {...r,incomingDate:r.incomingDate.toISOString().slice(0,10)};}
