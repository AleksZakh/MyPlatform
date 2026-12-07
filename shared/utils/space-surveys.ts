export type QuestionType='single'|'multi'|'text'|'rating';
export type Audience='ALL'|'USERS'|'NON_USERS'|'DEPARTMENT'|'SPACE_GROUP'|'EXTERNAL'|'EXTERNAL_GROUP';
export type Question={id:string;title:string;type:QuestionType;required:boolean;allowComment?:boolean;options:string[];condition:null|{questionId:string;equals:string}};
export type SurveyDraft={title:string;description:string;questions:Question[];audience:Audience;departmentIds:number[];groupIds:number[];startAt:string|null;endAt:string|null;notifyLaunch:boolean;notifyReminder:boolean;notifyResults:boolean};
export type Answers=Record<string,string|string[]|number>;
export type Comments=Record<string,string>;
export type SurveyReceipt={answers:Answers;comments:Comments};
export const COMMENT_LIMIT=1000;
export const QUESTION_TYPES={single:'Один вариант',multi:'Несколько вариантов',text:'Развёрнутый ответ',rating:'Оценка (1–5)'} as const;
export const AUDIENCES={ALL:'Все сотрудники',USERS:'Пользователи Space (активность за 30 дней)',NON_USERS:'Нет активности за 30 дней',DEPARTMENT:'Отделы',SPACE_GROUP:'Группы Space',EXTERNAL:'Все внешние пользователи Space',EXTERNAL_GROUP:'Внешние пользователи выбранных групп Space'} as const;
export const MIN_REPORT=5;
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const fail=(message:string):never=>{throw new Error(message)};
const string=(v:unknown,max:number,min=0):string=>{if(typeof v!=='string')return fail('Ожидается текст.');const s=v.trim();if(s.length<min||s.length>max)return fail(`Недопустимая длина текста (до ${max} символов).`);return s;};
export function positiveSurveyId(v:unknown):number{const n=typeof v==='string'&&/^\d+$/.test(v)?Number(v):v;if(typeof n!=='number'||!Number.isSafeInteger(n)||n<1||n>2147483647)return fail('Некорректный идентификатор.');return n;}
const ids=(v:unknown):number[]=>{if(!Array.isArray(v)||v.length>100)return fail('Некорректная аудитория.');return [...new Set(v.map(positiveSurveyId))]};
const bool=(v:unknown):boolean=>{if(typeof v!=='boolean')return fail('Некорректный параметр.');return v;};
const date=(v:unknown):string|null=>{if(v===null||v==='')return null;if(typeof v!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(v)||!Number.isFinite(Date.parse(v)))return fail('Некорректная дата.');const d=new Date(v).toISOString();if(d.slice(0,19)!==v.slice(0,19))return fail('Некорректная дата.');return d;};
export function parseDraft(v:unknown):SurveyDraft{
 if(!obj(v))return fail('Некорректный опрос.');
 const title=string(v.title,180,1),description=string(v.description,3000);
 if(!Array.isArray(v.questions)||v.questions.length>40)return fail('Допустимо не более 40 вопросов.');
 const seen=new Map<string,Question>();
 const questions=v.questions.map((raw):Question=>{
  if(!obj(raw))return fail('Некорректный вопрос.');
  const id=string(raw.id,64,1);if(!/^[a-zA-Z0-9_-]+$/.test(id)||['constructor','prototype','__proto__'].includes(id)||seen.has(id))return fail('Повторяющийся или недопустимый ID вопроса.');
  const type=raw.type;if(typeof type!=='string'||!Object.hasOwn(QUESTION_TYPES,type))return fail('Неизвестный тип вопроса.');
  const q:Question={id,title:string(raw.title,500,1),type:type as QuestionType,required:bool(raw.required),allowComment:raw.allowComment===undefined?false:bool(raw.allowComment),options:[],condition:null};
  if(q.type==='single'||q.type==='multi'){
   if(!Array.isArray(raw.options)||raw.options.length<2||raw.options.length>30)return fail('Укажите от 2 до 30 вариантов ответа.');
   q.options=raw.options.map(x=>string(x,200,1));if(new Set(q.options).size!==q.options.length)return fail('Варианты ответа должны быть уникальными.');
  }
  if(raw.condition!==null&&raw.condition!==undefined){if(!obj(raw.condition))return fail('Некорректное условие.');const source=seen.get(string(raw.condition.questionId,64,1));const equals=string(raw.condition.equals,200,1);if(!source||source.type!=='single'||source.condition||!source.options.includes(equals))return fail('Условие должно ссылаться на предыдущий безусловный вопрос с одним вариантом.');q.condition={questionId:source.id,equals};}
  seen.set(id,q);return q;
 });
 if(typeof v.audience!=='string'||!Object.hasOwn(AUDIENCES,v.audience))return fail('Неизвестная аудитория.');
 const audience=v.audience as Audience;
 return {title,description,questions,audience,departmentIds:audience==='DEPARTMENT'?ids(v.departmentIds):[],groupIds:audience==='SPACE_GROUP'||audience==='EXTERNAL_GROUP'?ids(v.groupIds):[],startAt:date(v.startAt),endAt:date(v.endAt),notifyLaunch:bool(v.notifyLaunch),notifyReminder:bool(v.notifyReminder),notifyResults:bool(v.notifyResults)};
}
export function validateLaunch(d:SurveyDraft,now=new Date()):{start:Date;end:Date}{
 if(!d.questions.length)return fail('Добавьте хотя бы один вопрос.');
 if(d.audience==='DEPARTMENT'&&!d.departmentIds.length||(d.audience==='SPACE_GROUP'||d.audience==='EXTERNAL_GROUP')&&!d.groupIds.length)return fail('Выберите аудиторию.');
 const start=d.startAt?new Date(d.startAt):now,end=d.endAt?new Date(d.endAt):null;
 if(!end||end<=now||end.getTime()-Math.max(start.getTime(),now.getTime())<60*60000||end.getTime()-Math.max(start.getTime(),now.getTime())>180*86400000)return fail('Срок опроса — от одного часа до 180 дней.');
 return {start:new Date(Math.max(start.getTime(),now.getTime())),end};
}
export function questionVisible(q:Question,answers:Answers):boolean{return !q.condition||answers[q.condition.questionId]===q.condition.equals;}
export function parseAnswers(questions:Question[],raw:unknown):Answers{
 if(!obj(raw))return fail('Некорректные ответы.');
 if(Object.keys(raw).some(k=>!questions.some(q=>q.id===k)))return fail('Неизвестный вопрос.');
 const result:Answers=Object.create(null);
 for(const q of questions){
  if(!questionVisible(q,result))continue;
  const v=raw[q.id];const empty=v===undefined||v===null||v===''||Array.isArray(v)&&!v.length||typeof v==='string'&&!v.trim();
  if(empty){if(q.required)return fail(`Ответьте на вопрос: ${q.title}`);continue;}
  if(q.type==='text'){result[q.id]=string(v,2000,1);}
  else if(q.type==='rating'){if(typeof v!=='number'||!Number.isInteger(v)||v<1||v>5)return fail('Оценка должна быть от 1 до 5.');result[q.id]=v;}
  else if(q.type==='single'){if(typeof v!=='string'||!q.options.includes(v))return fail('Выбран неизвестный вариант.');result[q.id]=v;}
  else {if(!Array.isArray(v)||v.length>q.options.length||v.some(x=>typeof x!=='string'||!q.options.includes(x))||new Set(v).size!==v.length)return fail('Выбраны недопустимые варианты.');result[q.id]=v as string[];}
 }
 return result;
}
/** Comments are optional and never substitute a mandatory answer. */
export function parseComments(questions:Question[],answers:Answers,raw:unknown):Comments{
 if(raw===undefined)return Object.create(null);
 if(!obj(raw))return fail('Некорректные комментарии.');
 const result:Comments=Object.create(null);
 for(const [id,value] of Object.entries(raw)){
  const q=questions.find(q=>q.id===id);
  if(!q||!q.allowComment)return fail('Комментарий к этому вопросу не разрешён.');
  if(!questionVisible(q,answers))continue;
  const comment=string(value,COMMENT_LIMIT);if(comment)result[id]=comment;
 }
 return result;
}
export type QuestionReport={id:string;title:string;type:QuestionType;answered:number;options:{label:string;count:number}[];average:number|null;texts:string[];textCount:number;suppressed:boolean;comments?:string[];commentCount?:number;commentsSuppressed?:boolean};
export function aggregateAnswers(questions:Question[],rows:Answers[],commentRows:Comments[]=[]):QuestionReport[]{
 return questions.map(q=>{
  const values=rows.map(r=>r[q.id]).filter(v=>v!==undefined),answered=values.length;
  const comments=q.allowComment?commentRows.map(r=>r[q.id]).filter((v):v is string=>typeof v==='string'&&!!v.trim()).sort((a,b)=>a.localeCompare(b,'ru')):[];
  // Separate threshold and ordering: comments are never paired with selected answers.
  const commentReport={comments:comments.length>=MIN_REPORT?comments.slice(0,500):[],commentCount:comments.length>=MIN_REPORT?comments.length:0,commentsSuppressed:comments.length>0&&comments.length<MIN_REPORT};
  // Threshold also applies to branching questions; no per-respondent grouping or timestamps.
  if(answered<MIN_REPORT)return {id:q.id,title:q.title,type:q.type,answered,options:[],average:null,texts:[],textCount:0,suppressed:true,...commentReport};
  const opts=q.type==='rating'?['1','2','3','4','5']:q.options;
  const options=opts.map(label=>({label,count:values.filter(v=>Array.isArray(v)?v.includes(label):String(v)===label).length}));
  const texts=q.type==='text'?values.filter((v):v is string=>typeof v==='string').sort((a,b)=>a.localeCompare(b,'ru')):[];
  return {id:q.id,title:q.title,type:q.type,answered,options,average:q.type==='rating'?Math.round(values.reduce<number>((n,v)=>n+Number(v),0)/answered*100)/100:null,texts:texts.slice(0,500),textCount:texts.length,suppressed:false,...commentReport};
 });
}
export function moscowInput(iso:string|null){if(!iso)return '';const d=new Date(Date.parse(iso)+3*3600000).toISOString();return `${d.slice(8,10)}.${d.slice(5,7)}.${d.slice(0,4)} ${d.slice(11,16)}`;}
export function parseMoscowInput(v:string):string|null{if(!v.trim())return null;const m=/^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2})$/.exec(v.trim());if(!m)return fail('Дата: дд.мм.гггг чч:мм (МСК).');const iso=new Date(`${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}:00+03:00`);if(!Number.isFinite(+iso)||moscowInput(iso.toISOString())!==v.trim())return fail('Некорректная дата.');return iso.toISOString();}
/** Convert Moscow wall-clock text to/from native datetime-local, without the browser timezone. */
export function surveyMoscowPickerValue(value:string):string {
 try{const iso=parseMoscowInput(value);return iso?new Date(Date.parse(iso)+3*3600000).toISOString().slice(0,16):'';}catch{return '';}
}
export function surveyMoscowPickerText(value:string):string {
 if(!value)return '';
 const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
 if(!m)return fail('Некорректная дата календаря.');
 const text=`${m[3]}.${m[2]}.${m[1]} ${m[4]}:${m[5]}`;
 parseMoscowInput(text);return text;
}
export const blankDraft=():SurveyDraft=>({title:'Новый опрос',description:'',questions:[],audience:'ALL',departmentIds:[],groupIds:[],startAt:null,endAt:null,notifyLaunch:false,notifyReminder:false,notifyResults:false});
const services=['Телефонный справочник и сотрудники','Документы, приказы и регламенты','Заявки и техническая поддержка','База знаний и библиотека','Календарь и планирование','Отчёты, реестры и рабочие данные','Согласования и поручения','Корпоративные новости','Обмен сообщениями и файлами','Другие сервисы'];
const q=(id:string,title:string,type:QuestionType,options:string[]=[],required=true,condition:Question['condition']=null):Question=>({id,title,type,options,required,condition,allowComment:true});
export function portalSurvey():SurveyDraft{return {...blankDraft(),title:'Опрос по развитию портала Space',description:'Помогите определить приоритеты развития корпоративного портала. Опрос предназначен для всех сотрудников, включая тех, кто пока не пользуется Space. Примеры сервисов — ориентиры, а не утверждение об их наличии в старом портале. Ответы обезличиваются в отчётах. Не указывайте ФИО, контакты и сведения ограниченного доступа. Ориентировочно 5–8 минут.',questions:[
 q('space_use','Пользуетесь ли вы порталом Space?','single',['Да, регулярно','Иногда','Пока не пользуюсь']),
 q('old_services','Какими сервисами старого портала вы активно пользовались?','multi',[...services,'Старым порталом не пользовался(ась)']),
 q('transfer','Какие сервисы необходимо перенести или восстановить в Space в первую очередь?','multi',[...services,'Не требуется / затрудняюсь ответить']),
 q('missing','Каких сервисов не было в старом портале, но они очень нужны для вашей работы?','text',[],false),
 q('change','Что вы хотели бы изменить в уже существующем портале Space (интерфейс, скорость, поиск, процессы)?','text',[],false),
 q('rating','Оцените удобство Space, если уже пользовались им (1 — совсем неудобно, 5 — очень удобно).','rating',[],false),
 q('old_detail','Уточните названия или назначение сервисов старого портала, которые не попали в список. Какие задачи вы решали с их помощью?','text',[],false),
 q('priority','Какой ОДИН сервис или сценарий работы должен получить наивысший приоритет?','single',[...services,'Затрудняюсь ответить']),
 q('barriers','Что мешает вам начать или чаще пользоваться Space?','multi',['Не знаю о возможностях','Нет доступа / проблемы входа','Нет необходимых сервисов','Неудобный интерфейс','Медленная работа','Привычнее старые инструменты','Нет необходимости','Другое','Ничего не мешает'],true),
 q('nonuser','Что необходимо сделать, чтобы вы начали пользоваться Space?','text',[],false,{questionId:'space_use',equals:'Пока не пользуюсь'}),
 q('workflow','Какие повседневные операции можно упростить или автоматизировать? Опишите задачу и ожидаемый результат.','text',[],false),
 q('feedback','Дополнительные пожелания.','text',[],false),
]};}
export type SurveyCard={id:number;title:string;description:string;authorName?:string;state:string;startAt:string|null;endAt:string|null;audience:Audience;audienceCount:number;completed?:number;submitted?:boolean;resultsShared?:boolean;canManage:boolean;canEditTemplate?:boolean};
export type SurveyDetail=SurveyCard&{draft:SurveyDraft;revision:number;receipt?:SurveyReceipt|null};
export type SurveyReport={audienceCount:number;completed:number;answerCount:number|null;coverage:number;closed:boolean;detailsAvailable:boolean;questions:QuestionReport[];mail?:Record<string,number>;chat?:Record<string,number>};
