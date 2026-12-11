<script setup lang="ts">
import AudiencePanel from '~/components/surveys/AudiencePanel.vue';
import QuestionEditor from '~/components/surveys/QuestionEditor.vue';
import AnswerForm from '~/components/surveys/AnswerForm.vue';
import ReportPanel from '~/components/surveys/ReportPanel.vue';
import TemplateSharePanel from '~/components/surveys/TemplateSharePanel.vue';
import SurveyListMeta from '~/components/surveys/SurveyListMeta.vue';
import { AUDIENCES,blankDraft,portalSurvey,parseMoscowInput,moscowInput,parseDraft,validateLaunch,type SurveyDraft,type SurveyCard,type SurveyDetail,type SurveyReport } from '~~/shared/utils/space-surveys';
import '~/assets/css/space-surveys.css';
useSeoMeta({title:'Space — Центр проведения опросов'});
type Detail=SurveyDetail&{canRespond?:boolean};
type Catalog={owned:SurveyCard[];sharedTemplates:SurveyCard[];available:SurveyCard[];departments:{id:number;name:string}[];groups:{id:number;name:string}[];canNotify:boolean;canCreate:boolean};
const nav=[{id:'mine',label:'Мои опросы',icon:'lucide:files'},{id:'constructor',label:'Конструктор',icon:'lucide:pencil'},{id:'launches',label:'Запуски',icon:'lucide:play-circle'},{id:'reports',label:'Отчёты',icon:'lucide:chart-no-axes-combined'},{id:'templates',label:'Шаблоны',icon:'lucide:layers'}] as const;
type Tab=typeof nav[number]['id']|'answer'|'preview'|'results';
type PublishedResult={id:number;title:string;report:SurveyReport};
const publicReport=ref<PublishedResult|null>(null),autoPublish=ref(false);
const tab=ref<Tab>('mine'),catalog=ref<Catalog|null>(null),chosen=ref<Detail|null>(null),draft=ref<SurveyDraft>(blankDraft()),report=ref<SurveyReport|null>(null);
const sharing=ref(false);
const startText=ref(''),endText=ref(''),busy=ref(false),reportBusy=ref(false),loading=ref(true),error=ref(''),notice=ref(''),search=ref(''),baseline=ref('');
const route=useRoute(),router=useRouter(),{user,loggedIn}=useUserSession();
const identity=()=>loggedIn.value?user.value?.id:null;
let generation=0,reportGeneration=0,disposed=false;
const clone=<T,>(v:T):T=>JSON.parse(JSON.stringify(v));
const snapshot=()=>JSON.stringify([draft.value,startText.value,endText.value]);
const dirty=computed(()=>baseline.value!==snapshot());
const locked=computed(()=>!!chosen.value&&!['DRAFT','TEMPLATE'].includes(chosen.value.state));
const canEdit=computed(()=>catalog.value?.canCreate===true&&!locked.value&&(!chosen.value||chosen.value.canManage||chosen.value.canEditTemplate));
const readonly=computed(()=>!canEdit.value||busy.value||sharing.value);
const labels:Record<string,string>={DRAFT:'Черновик',TEMPLATE:'Шаблон',OPEN:'Выполняется',SCHEDULED:'Запланирован',CLOSED:'Завершён'};
const matches=(row:SurveyCard)=>row.title.toLocaleLowerCase('ru-RU').includes(search.value.trim().toLocaleLowerCase('ru-RU'));
const owned=computed(()=>catalog.value?.owned.filter(row=>row.state!=='TEMPLATE'&&matches(row))||[]);
const available=computed(()=>catalog.value?.available.filter(r=>!r.submitted&&r.state==='OPEN'&&matches(r))||[]);
const completed=computed(()=>catalog.value?.available.filter(r=>r.submitted&&matches(r))||[]);
const runs=computed(()=>owned.value.filter(row=>!['DRAFT','TEMPLATE'].includes(row.state)));
const templates=computed(()=>catalog.value?.owned.filter(row=>row.state==='TEMPLATE'&&matches(row))||[]);
const sharedTemplates=computed(()=>catalog.value?.sharedTemplates.filter(matches)||[]);
const pendingCount=computed(()=>catalog.value?.available.filter(x=>x.state==='OPEN'&&!x.submitted).length||0);
const displayError=(e:any)=>e?.data?.message||e?.statusMessage||'Не удалось выполнить операцию. Повторите попытку.';
function replaceDraft(d:SurveyDraft){autoPublish.value=false;draft.value=clone(d);startText.value=moscowInput(d.startAt);endText.value=moscowInput(d.endAt);baseline.value=snapshot();}
function mayLeave(){return !dirty.value||!canEdit.value||window.confirm('Есть несохранённые изменения опроса. Продолжить без сохранения?');}
function reset(d:SurveyDraft=blankDraft()){if(!catalog.value?.canCreate||!mayLeave())return;sharing.value=false;chosen.value=null;report.value=null;reportGeneration++;reportBusy.value=false;replaceDraft(d);tab.value='constructor';error.value='';notice.value='';}
function useTemplate(d:SurveyDraft){const copy=clone(d);copy.startAt=null;copy.endAt=null;copy.notifyLaunch=false;copy.notifyReminder=false;copy.notifyResults=false;reset(copy);}
function addQuestion(){if(readonly.value||draft.value.questions.length>=40)return;draft.value.questions.push({id:crypto.randomUUID(),title:'Новый вопрос',type:'single',required:true,allowComment:false,options:['Вариант 1','Вариант 2'],condition:null});}
function removeQuestion(index:number){const removed=draft.value.questions.splice(index,1)[0];if(removed)for(const q of draft.value.questions)if(q.condition?.questionId===removed.id)q.condition=null;}
function duplicateQuestion(index:number){if(draft.value.questions.length>=40)return;const original=draft.value.questions[index];if(original)draft.value.questions.splice(index+1,0,{...clone(original),id:crypto.randomUUID()});}
function moveQuestion(index:number,delta:number){const list=draft.value.questions,next=index+delta;if(next<0||next>=list.length)return;const q=list.splice(index,1)[0]!;list.splice(next,0,q);for(let i=0;i<list.length;i++){const condition=list[i]!.condition;if(condition&&!list.slice(0,i).some(s=>s.id===condition.questionId))list[i]!.condition=null;}}
const dragging=ref<number|null>(null);
function dropQuestion(index:number){if(dragging.value!==null&&dragging.value!==index&&!readonly.value)moveQuestion(dragging.value,index-dragging.value);dragging.value=null;}
function switchTab(t:Tab){if(busy.value||(!catalog.value?.canCreate&&!['mine','answer'].includes(t)))return;sharing.value=false;if(t!=='results')publicReport.value=null;if(chosen.value&&!chosen.value.canManage&&(t==='reports'||(!chosen.value.canEditTemplate&&['constructor','preview'].includes(t)))){chosen.value=null;report.value=null;reportGeneration++;reportBusy.value=false;replaceDraft(blankDraft());}error.value='';notice.value='';tab.value=t;}
async function loadCatalog(){const uid=identity(),g=generation;if(!uid)return;try{const result=await $fetch<Catalog>('/api/surveys',{retry:0});if(!disposed&&generation===g&&identity()===uid)catalog.value=result;}catch(e){if(!disposed&&generation===g&&identity()===uid)error.value=displayError(e);}finally{if(generation===g)loading.value=false;}}
async function refreshReport(){const id=chosen.value?.id,uid=identity();if(!id||!uid||reportBusy.value||!chosen.value?.canManage)return;
 if(['DRAFT','TEMPLATE'].includes(chosen.value!.state)){report.value=null;return;}
 const token=++reportGeneration,g=generation;reportBusy.value=true;try{const r=await $fetch<SurveyReport>(`/api/surveys/${id}/report`,{retry:0});if(!disposed&&g===generation&&token===reportGeneration&&uid===identity()&&chosen.value?.id===id){report.value=r;if(r.closed&&chosen.value)chosen.value.state='CLOSED';}}catch(e){if(token===reportGeneration&&g===generation&&tab.value==='reports')error.value=displayError(e);}finally{if(token===reportGeneration)reportBusy.value=false;}}
async function select(id:number,t:Tab,force=false){if(busy.value||(!force&&!mayLeave()))return;sharing.value=false;const uid=identity(),g=generation;busy.value=true;error.value='';notice.value='';report.value=null;reportGeneration++;reportBusy.value=false;
 try{const row=await $fetch<Detail>(`/api/surveys/${id}`,{query:{mode:t==='answer'?'answer':'manage'},retry:0});if(disposed||uid!==identity()||g!==generation)return;if(!row.canManage&&!(row.canEditTemplate&&t==='constructor')&&t!=='answer'){if(t==='reports'&&row.submitted){t='answer';}else{throw new Error('Опрос доступен только для прохождения.');}}
 chosen.value=row;replaceDraft(row.draft);tab.value=t;if(row.canManage&&t!=='answer')await refreshReport();}
 catch(e){if(!disposed&&g===generation)error.value=displayError(e);}finally{if(g===generation)busy.value=false;}}
// Prepare an independently owned, persisted draft from the saved revision.
async function prepareTemplate(id:number){
 if(busy.value||sharing.value||!catalog.value?.canCreate)return;
 if(chosen.value?.id===id&&dirty.value){error.value='Сначала сохраните изменения общего шаблона.';return;}
 if(!mayLeave())return;
 const uid=identity(),g=generation;if(!uid)return;
 busy.value=true;error.value='';notice.value='';
 try{
  const source=chosen.value?.id===id?chosen.value:await $fetch<Detail>(`/api/surveys/${id}`,{query:{mode:'manage'},retry:0});
  if(disposed||g!==generation||uid!==identity())return;
  if(source.state!=='TEMPLATE'||(!source.canManage&&!source.canEditTemplate))throw new Error('Шаблон недоступен.');
  const row=await $fetch<Detail>(`/api/surveys/${id}/prepare`,{method:'POST',headers:{'x-space-survey':'1'},body:{revision:source.revision},retry:0});
  if(disposed||g!==generation||uid!==identity())return;
  sharing.value=false;reportGeneration++;reportBusy.value=false;report.value=null;chosen.value=row;replaceDraft(row.draft);tab.value='constructor';
  notice.value='Создан ваш черновик. Проверьте аудиторию, укажите даты и нажмите «Запустить опрос». Исходный шаблон не изменён.';
  // Remove a stale invitation URL. A reload of this URL opens the new personal draft.
  try{await router.replace({query:{...route.query,template:undefined,take:undefined,report:undefined,draft:String(row.id)}});}catch{/* The draft is saved and available in My surveys. */}
  await loadCatalog();
 }catch(e){if(!disposed&&g===generation&&uid===identity())error.value=displayError(e);}finally{if(g===generation)busy.value=false;}
}
async function save(action:'save'|'template'|'launch'|'close'){if(sharing.value||(chosen.value?.canEditTemplate&&action!=='save')||busy.value||!catalog.value?.canCreate||(!canEdit.value&&action!=='close'))return;error.value='';notice.value='';let payload:SurveyDraft;
 try{payload=parseDraft({...draft.value,startAt:parseMoscowInput(startText.value),endAt:parseMoscowInput(endText.value)});if(action==='launch')validateLaunch(payload);}catch(e){error.value=e instanceof Error?e.message:'Проверьте данные.';return;}
 if(action==='launch'&&!window.confirm('Запустить опрос? Аудитория и вопросы будут зафиксированы.\nМессенджер: приглашение с даты начала.\nПочта: '+(payload.notifyLaunch?'приглашение включено (с учётом настроек получателей).':'приглашение выключено.')+(autoPublish.value&&!['EXTERNAL','EXTERNAL_GROUP'].includes(payload.audience)?'\nПосле завершения: публикация сводной статистики для внутренней аудитории и уведомление в Space'+(catalog.value?.canNotify?' и по почте':'')+'.':'')+'\nПродолжить?'))return;
 if(action==='close'&&!window.confirm('Завершить опрос досрочно? После этого ответы приниматься не будут.'))return;
 const uid=identity(),g=generation;busy.value=true;try{const row=await $fetch<Detail>('/api/surveys',{method:'POST',headers:{'x-space-survey':'1'},body:{action,draft:payload,confirm:action==='launch',...(action==='launch'?{publishResults:autoPublish.value&&!['EXTERNAL','EXTERNAL_GROUP'].includes(payload.audience)}:{}),...(action!=='template'&&chosen.value?{id:chosen.value.id,revision:chosen.value.revision}:{})},retry:0});if(disposed||g!==generation||uid!==identity())return;chosen.value=row;replaceDraft(row.draft);notice.value=action==='launch'?'Опрос запущен или запланирован.':action==='close'?'Опрос завершён.':action==='template'||row.state==='TEMPLATE'?'Шаблон сохранён.':'Черновик сохранён.';await loadCatalog();if(action==='launch'||action==='close')await refreshReport();}
 catch(e){if(g===generation)error.value=displayError(e);}finally{if(g===generation)busy.value=false;}}
async function queueInvitations(channel:'chat'|'email'){
 const row=chosen.value,uid=identity(),g=generation;
 if(busy.value||!row?.canManage||!uid||!['OPEN','SCHEDULED'].includes(row.state)||(channel==='email'&&!catalog.value?.canNotify))return;
 if(!window.confirm(channel==='email'?'Поставить в очередь недостающие почтовые приглашения? Почтовые предпочтения сотрудников учитываются. Уже обработанные письма не повторяются.':'Поставить в очередь недостающие приглашения в мессенджере? Уже обработанные сообщения не повторяются.'))return;
 busy.value=true;error.value='';notice.value='';
 try{
  const result=await $fetch<{queued:number;existing:number}>(`/api/surveys/${row.id}/invitations`,{method:'POST',headers:{'x-space-survey':'1'},body:{channel,confirm:true},retry:0});
  if(disposed||g!==generation||uid!==identity()||chosen.value?.id!==row.id)return;
  notice.value=`Новых приглашений в очереди: ${result.queued}. Уже существуют: ${result.existing}.`;
  await refreshReport();
 }catch(e){if(!disposed&&g===generation&&uid===identity())error.value=displayError(e);}finally{if(g===generation)busy.value=false;}
}
async function deleteTemplate(id:number){
 if(busy.value||sharing.value||!catalog.value?.canCreate||!mayLeave())return;
 const uid=identity(),g=generation;if(!uid)return;
 busy.value=true;error.value='';notice.value='';
 try{
  const source=await $fetch<Detail>(`/api/surveys/${id}`,{query:{mode:'manage'},retry:0});
  if(disposed||g!==generation||uid!==identity())return;
  if(source.state!=='TEMPLATE'||!source.canManage)throw Error('Удалять шаблон может только его автор.');
  if(!window.confirm(`Удалить шаблон «${source.title}»? Доступ редакторов будет отозван. Созданные ранее опросы сохранятся. Действие необратимо.`))return;
  await $fetch(`/api/surveys/${id}/template`,{method:'DELETE',headers:{'x-space-survey':'1'},body:{revision:source.revision},retry:0});
  if(disposed||g!==generation||uid!==identity())return;
  if(chosen.value?.id===id){chosen.value=null;report.value=null;reportGeneration++;reportBusy.value=false;replaceDraft(blankDraft());tab.value='templates';if(route.query.template===String(id))try{await router.replace({query:{...route.query,template:undefined}});}catch{/* Template has been deleted. */}}
  notice.value='Шаблон удалён. Созданные опросы сохранены.';await loadCatalog();
 }catch(e){if(!disposed&&g===generation&&uid===identity())error.value=displayError(e);}finally{if(g===generation)busy.value=false;}
}
async function deleteRun(id:number){
 if(busy.value||sharing.value||!catalog.value?.canCreate||!mayLeave())return;
 const uid=identity(),g=generation;if(!uid)return;
 busy.value=true;error.value='';notice.value='';
 try{
  const source=await $fetch<Detail>(`/api/surveys/${id}`,{query:{mode:'manage'},retry:0});
  if(disposed||g!==generation||uid!==identity())return;
  if(source.state!=='CLOSED'||!source.canManage)throw Error('Удалить можно только свой завершённый опрос.');
  if(!window.confirm(`Удалить опрос «${source.title}» из списка? Общий отчёт станет недоступен, оставшиеся приглашения и письма будут отменены. Данные и личные ответы участников сохранятся. Продолжить?`))return;
  await $fetch(`/api/surveys/${id}/run`,{method:'DELETE',headers:{'x-space-survey':'1'},body:{revision:source.revision,confirm:true},retry:0});
  if(disposed||g!==generation||uid!==identity())return;
  if(chosen.value?.id===id){chosen.value=null;report.value=null;reportGeneration++;reportBusy.value=false;replaceDraft(blankDraft());tab.value='mine';}
  const query={...route.query};let changed=false;
  for(const key of ['take','report','draft','results'])if(query[key]===String(id)){delete query[key];changed=true;}
  if(changed)try{await router.replace({query});}catch{/* Removal is committed. */}
  await loadCatalog();
  if(!disposed&&g===generation&&uid===identity())notice.value='Опрос удалён из списка. Личные ответы участников сохранены.';
 }catch(e){if(!disposed&&g===generation&&uid===identity())error.value=displayError(e);}finally{if(g===generation)busy.value=false;}
}
const previewDetail=computed<Detail>(()=>({id:chosen.value?.id||0,title:draft.value.title,description:draft.value.description,state:'DRAFT',startAt:null,endAt:null,audience:draft.value.audience,audienceCount:0,canManage:true,revision:chosen.value?.revision||1,draft:draft.value,canRespond:true}));
async function auditActivity(id:number,action:'LINK'|'PREVIEW'){await $fetch(`/api/surveys/${id}/activity`,{method:'POST',headers:{'x-space-survey':'1'},body:{action},retry:0});}
async function previewSurvey(){const uid=identity(),g=generation,id=chosen.value?.id;if(id){try{await auditActivity(id,'PREVIEW');}catch(e){if(g===generation)error.value=displayError(e);return;}}if(!disposed&&uid===identity()&&g===generation&&id===chosen.value?.id)switchTab('preview');}
async function completedAnswer(){const id=chosen.value?.id,uid=identity(),g=generation;if(id){await loadCatalog();if(!disposed&&uid===identity()&&g===generation&&chosen.value?.id===id&&tab.value==='answer')await select(id,'answer',true);}}
async function copyLink(id:number,mode:'take'|'report'|'results'='take'){const uid=identity(),g=generation;try{await auditActivity(id,'LINK');}catch(e){if(g===generation)error.value=displayError(e);return;}if(disposed||uid!==identity()||g!==generation)return;try{await navigator.clipboard.writeText(`${location.origin}/surveys?${mode}=${id}`);notice.value='Ссылка скопирована.';}catch{notice.value=`Ссылка: ${location.origin}/surveys?${mode}=${id}`;}}
async function openSharing(id:number){await select(id,'constructor');if(chosen.value?.id===id&&chosen.value.state==='TEMPLATE'&&chosen.value.canManage&&!dirty.value)sharing.value=true;}
function sharedSaved(result:{revision:number;added:number;removed:number;queued:number;withoutEmail:number}){if(!chosen.value||!sharing.value)return;chosen.value.revision=result.revision;sharing.value=false;notice.value=`Доступ сохранён. Добавлено: ${result.added}; отозвано: ${result.removed}; писем в очереди: ${result.queued}.`+(result.withoutEmail?` Нет email: ${result.withoutEmail}.`:'');void loadCatalog();}
async function publishResults(channel:'chat'|'email'){
 const row=chosen.value,uid=identity(),g=generation;
 if(busy.value||!row?.canManage||!uid||!report.value?.detailsAvailable||(channel==='email'&&!catalog.value?.canNotify))return;
 if(!window.confirm('Опубликовать обезличенные сводные итоги для всех приглашённых внутренних сотрудников и поставить уведомления '+(channel==='email'?'по почте':'в мессенджере')+' в очередь? Свободные ответы и комментарии не публикуются. Повторно обработанные задания не отправляются.'))return;
 busy.value=true;error.value='';notice.value='';
 try{const result=await $fetch<{queued:number;existing:number}>(`/api/surveys/${row.id}/results`,{method:'POST',headers:{'x-space-survey':'1'},body:{channel,confirm:true},retry:0});if(disposed||g!==generation||uid!==identity()||chosen.value?.id!==row.id)return;notice.value=`Итоги опубликованы. Новых уведомлений в очереди: ${result.queued}; уже существуют: ${result.existing}.`;await refreshReport();await loadCatalog();}
 catch(e){if(!disposed&&g===generation&&uid===identity())error.value=displayError(e);}finally{if(g===generation)busy.value=false;}
}
async function openResults(id:number,force=false){
 if(busy.value||(!force&&!mayLeave()))return;const uid=identity(),g=generation;if(!uid)return;busy.value=true;error.value='';notice.value='';publicReport.value=null;sharing.value=false;tab.value='results';
 try{const data=await $fetch<PublishedResult>(`/api/surveys/${id}/results`,{retry:0});if(!disposed&&g===generation&&uid===identity())publicReport.value=data;}
 catch(e){if(!disposed&&g===generation&&uid===identity())error.value=displayError(e);}finally{if(g===generation)busy.value=false;}
}
async function followQuery(){const resultId=route.query.results;if(typeof resultId==='string'&&/^[1-9]\d{0,9}$/.test(resultId)){await openResults(Number(resultId),true);return;}const raw=route.query.template??route.query.take??route.query.report??route.query.draft;const id=typeof raw==='string'&&/^\d+$/.test(raw)?Number(raw):0;if(id&&!(route.query.draft&&chosen.value?.id===id&&tab.value==='constructor'))await select(id,(route.query.template||route.query.draft)?'constructor':route.query.report?'reports':'answer',true);}
async function initialize(){sharing.value=false;publicReport.value=null;generation++;reportGeneration++;catalog.value=null;chosen.value=null;report.value=null;reportBusy.value=false;busy.value=false;error.value='';notice.value='';loading.value=true;tab.value='mine';replaceDraft(blankDraft());await loadCatalog();if(route.query.template||route.query.take||route.query.report||route.query.draft||route.query.results)await followQuery();}
onMounted(()=>{watch(identity,()=>void initialize(),{immediate:true});watch(()=>[route.query.template,route.query.take,route.query.report,route.query.draft,route.query.results],()=>void followQuery());});
onBeforeUnmount(()=>{disposed=true;generation++;reportGeneration++;});
</script>
<template>
 <section class="sv-workspace">
  <header class="sv-title"><span class="sv-title-icon"><Icon name="streamline-freehand-color:share-megaphone" mode="svg"/></span><div><h1>Центр проведения опросов</h1><p>Создание, запуск и анализ корпоративных опросов</p></div></header>
  <p v-if="error" class="sv-error" role="alert">{{error}}</p><p v-if="notice" class="sv-success" role="status">{{notice}}</p>
  <div v-if="loading&&!catalog" class="sv-info">Загрузка центра опросов…</div>
  <div v-else-if="!catalog" class="sv-info">Центр опросов недоступен. <button class="sv-button" @click="initialize">Повторить</button></div>
  <div v-else class="sv-shell">
    <aside class="sv-navigation sv-panel"><nav aria-label="Центр опросов"><button v-for="item in nav.filter(n=>catalog?.canCreate||n.id==='mine')" :key="item.id" :class="{active:tab===item.id}" :aria-current="tab===item.id?'page':undefined" type="button" :disabled="busy" @click="switchTab(item.id);if(item.id==='reports')refreshReport()"><Icon :name="item.icon"/><span>{{item.label}}</span><span v-if="item.id==='mine'&&pendingCount" class="sv-count">{{pendingCount}}</span></button></nav><button type="button" v-if="catalog.canCreate" class="sv-button sv-primary sv-new" :disabled="busy" @click="reset()"><Icon name="lucide:plus"/> Создать опрос</button></aside>
    <div v-if="tab==='constructor'&&catalog.canCreate" class="sv-workarea sv-designer">
      <section class="sv-panel sv-constructor"><header class="sv-panel-head"><button class="sv-icon" type="button" title="К списку опросов" @click="switchTab('mine')"><Icon name="lucide:chevron-left"/></button><h2>Конструктор опроса</h2><span class="sv-spacer"/><button v-if="chosen?.state==='TEMPLATE'&&chosen.canManage" class="sv-button" type="button" :disabled="busy||dirty||sharing" @click="sharing=true"><Icon name="lucide:share-2"/> Поделиться</button><button v-if="chosen?.state==='TEMPLATE'&&chosen.canManage" class="sv-button" type="button" :disabled="busy||sharing" @click="deleteTemplate(chosen.id)"><Icon name="lucide:trash-2"/> Удалить</button><button v-if="chosen?.state!=='TEMPLATE'" class="sv-button" type="button" :disabled="readonly" @click="save('template')"><Icon name="lucide:layers"/> Сохранить как шаблон</button><button v-if="chosen?.state==='TEMPLATE'&&(chosen.canManage||chosen.canEditTemplate)" class="sv-button sv-primary" type="button" :disabled="busy||sharing||dirty" @click="prepareTemplate(chosen.id)"><Icon name="lucide:play"/> Подготовить запуск</button><button v-if="!locked&&chosen?.state!=='TEMPLATE'" class="sv-button sv-primary" type="button" :disabled="readonly" @click="save('launch')"><Icon name="lucide:play"/> Запустить опрос</button><button v-if="locked&&chosen?.canManage&&chosen?.state!=='CLOSED'" class="sv-button" type="button" :disabled="busy" @click="save('close')">Завершить</button></header>
       <div class="sv-editor-scroll"><p v-if="chosen?.canEditTemplate" class="sv-info">Общий шаблон · Изменения сохраняются у автора. Сохраните правки и нажмите «Подготовить запуск», чтобы создать собственный опрос с вашей аудиторией и датами.</p><div class="sv-definition"><label class="sv-field">Название опроса <span class="sv-required">*</span><input v-model="draft.title" maxlength="180" :disabled="readonly"/></label><div class="sv-field">Статус <span class="sv-tag">{{labels[chosen?.state||'DRAFT']}}</span></div><label class="sv-check sv-anonymous" title="Отчёт обезличен, личная копия доступна участнику"><input type="checkbox" checked disabled/>Обезличенный отчёт <Icon name="lucide:info"/></label><div class="sv-field sv-date-summary">Срок проведения<small v-if="chosen?.state==='TEMPLATE'">Задаётся при подготовке запуска</small><small v-else>{{startText||'Сразу'}} — {{endText||'Не задан'}}</small></div></div>
       <div class="sv-description"><Icon name="lucide:users"/><div><strong>Опрос для выбранной аудитории</strong><textarea v-model="draft.description" rows="2" maxlength="3000" :disabled="readonly" placeholder="Цель опроса и инструкция для участников" aria-label="Описание опроса"/></div></div>
       <div v-if="!locked&&!chosen?.canEditTemplate&&chosen?.state!=='TEMPLATE'&&!['EXTERNAL','EXTERNAL_GROUP'].includes(draft.audience)" class="sv-info"><label class="sv-check"><input v-model="autoPublish" type="checkbox" :disabled="readonly"/> Автоматически опубликовать итоги и уведомить внутреннюю аудиторию после завершения</label><small class="sv-muted sv-small">Только сводная статистика, при достаточном числе ответов. Мессенджер Space{{catalog.canNotify?' и электронная почта с учётом настроек получателей':''}}. Настройка действует для текущего запуска.</small></div>
       <div class="sv-questions"><QuestionEditor v-for="(q,i) in draft.questions" :key="q.id" :question="q" :index="i" :questions="draft.questions" :readonly="readonly" @remove="removeQuestion(i)" @duplicate="duplicateQuestion(i)" @move="moveQuestion(i,$event)" @drag="dragging=i" @drop="dropQuestion(i)" @drag-end="dragging=null"/></div>
       <button v-if="!locked" class="sv-add-question" type="button" :disabled="readonly||draft.questions.length>=40" @click="addQuestion"><Icon name="lucide:plus"/> Добавить вопрос</button>
       <p v-if="!draft.questions.length" class="sv-muted">Добавьте вопросы или выберите готовый шаблон в меню слева.</p>
       </div><footer class="sv-editor-actions"><span v-if="dirty&&canEdit" class="sv-muted sv-small">Есть несохранённые изменения</span><span class="sv-spacer"/><button v-if="!locked" class="sv-button" type="button" :disabled="readonly" @click="save('save')">{{busy?'Сохранение…':chosen?.state==='TEMPLATE'?'Сохранить шаблон':'Сохранить черновик'}}</button><button class="sv-button" type="button" :disabled="busy" @click="previewSurvey"><Icon name="lucide:eye"/> Предпросмотр</button><button v-if="locked" class="sv-button" type="button" :disabled="busy" @click="useTemplate(draft)">Создать копию</button><button v-if="locked&&chosen" class="sv-button" type="button" @click="copyLink(chosen.id)"><Icon name="lucide:link"/> Ссылка</button></footer>
      </section>
      <div class="sv-right"><TemplateSharePanel v-if="sharing&&chosen?.state==='TEMPLATE'&&chosen.canManage" :key="chosen.id" :survey-id="chosen.id" :revision="chosen.revision" @close="sharing=false" @saved="sharedSaved"/><section v-else-if="chosen?.canEditTemplate" class="sv-panel sv-template-prepare"><header class="sv-panel-head"><Icon name="lucide:calendar-days"/><h2>Аудитория и запуск</h2></header><div class="sv-prepare-body"><p>Создайте отдельный опрос из сохранённого шаблона. После этого можно будет выбрать аудиторию, даты начала и окончания.</p><p class="sv-muted sv-small">Автор шаблона не получает права на ваш опрос или его результаты.</p><button type="button" class="sv-button sv-primary" :disabled="busy||dirty" @click="prepareTemplate(chosen.id)"><Icon name="lucide:play"/> Подготовить запуск</button><small v-if="dirty" class="sv-muted">Сначала сохраните изменения шаблона.</small></div></section><AudiencePanel v-else v-model:start="startText" v-model:end="endText" :draft="draft" :departments="catalog.departments" :groups="catalog.groups" :can-notify="catalog.canNotify" :readonly="readonly||!!chosen?.canEditTemplate" :audience-count="chosen?.audienceCount"/><section v-if="!sharing&&chosen?.canManage&&['OPEN','SCHEDULED'].includes(chosen.state)" class="sv-panel sv-invitation-panel"><header class="sv-panel-head"><Icon name="lucide:send"/><h2>Приглашения</h2></header><div class="sv-prepare-body"><p class="sv-small sv-muted">Добавить недостающие приглашения для ещё не ответивших. Уже обработанные уведомления не повторяются.</p><div class="sv-row sv-wrap"><button type="button" class="sv-button" :disabled="busy" @click="queueInvitations('chat')"><Icon name="lucide:messages-square"/> В мессенджер</button><button v-if="catalog.canNotify" type="button" class="sv-button" :disabled="busy" @click="queueInvitations('email')"><Icon name="lucide:mail"/> На почту</button></div></div></section><ReportPanel v-if="!sharing&&!chosen?.canEditTemplate" :report="report" :survey-id="chosen?.canManage?chosen.id:undefined" :busy="reportBusy" @refresh="refreshReport" @open="switchTab('reports');refreshReport()"/></div>
    </div>
    <div v-else-if="tab==='answer'&&chosen" class="sv-workarea sv-single"><AnswerForm :survey="chosen" @back="switchTab('mine')" @complete="completedAnswer"/></div>
    <div v-else-if="tab==='preview'" class="sv-workarea sv-single"><AnswerForm :survey="previewDetail" preview @back="switchTab('constructor')"/></div>
    <div v-else-if="tab==='results'" class="sv-workarea sv-single"><ReportPanel v-if="publicReport" :report="publicReport.report" :title="publicReport.title" :busy="busy" full published-view @refresh="publicReport&&openResults(publicReport.id,true)"/><section v-else class="sv-panel sv-list"><header class="sv-panel-head"><h2>Опубликованные итоги</h2></header><div class="sv-list-body"><p class="sv-muted">{{busy?'Загрузка итогов…':'Итоги недоступны.'}}</p><button type="button" class="sv-button" :disabled="busy" @click="switchTab('mine')">Мои опросы</button></div></section></div>
    <div v-else-if="tab==='reports'&&catalog.canCreate" class="sv-workarea sv-report-page"><section class="sv-panel sv-list"><header class="sv-panel-head"><Icon name="lucide:chart-column"/><h2>Опросы</h2></header><div class="sv-list-body"><article v-for="r in runs" :key="r.id" class="sv-run-report-item"><button class="sv-list-item" :class="{selected:chosen?.id===r.id}" :disabled="busy" @click="select(r.id,'reports')"><strong>{{r.title}}</strong><SurveyListMeta :survey="r"/><small>{{r.audienceCount}} чел.</small></button><button v-if="r.state==='CLOSED'&&r.canManage" class="sv-button" type="button" :disabled="busy" title="Удалить опрос из списка" @click="deleteRun(r.id)"><Icon name="lucide:trash-2"/> Удалить</button></article><p v-if="!runs.length" class="sv-muted">Нет запущенных опросов.</p></div></section><ReportPanel :report="report" :survey-id="chosen?.canManage?chosen.id:undefined" :title="chosen?.title" :busy="reportBusy||busy" :can-notify="catalog.canNotify" full @refresh="refreshReport" @publish="publishResults" @copy-results="chosen&&copyLink(chosen.id,'results')"/></div>
    <div v-else class="sv-workarea sv-single"><section class="sv-panel sv-list"><header class="sv-panel-head"><Icon :name="tab==='templates'?'lucide:layers':'lucide:files'"/><h2>{{tab==='templates'?'Шаблоны опросов':tab==='launches'?'Запуски опросов':'Мои опросы'}}</h2><span class="sv-spacer"/><input v-model="search" class="sv-search" placeholder="Поиск по названию" aria-label="Поиск опроса"/><button class="sv-icon" title="Обновить" :disabled="busy" @click="loadCatalog"><Icon name="lucide:refresh-cw"/></button></header>
      <div class="sv-list-body">
       <template v-if="tab==='templates'&&catalog.canCreate"><h3>Готовые корпоративные анкеты</h3><article class="sv-list-card"><div><strong>Опрос по развитию портала Space</strong><p>12 вопросов: старый портал, перенос сервисов, новые потребности, оценка и причины отказа от Space.</p></div><button class="sv-button sv-primary" @click="useTemplate(portalSurvey())">Использовать</button></article><h3>Мои шаблоны</h3><article v-for="r in templates" :key="r.id" class="sv-list-card"><div><strong>{{r.title}}</strong><p>{{r.description}}</p></div><div class="sv-row sv-wrap"><button class="sv-button" :disabled="busy" @click="select(r.id,'constructor')"><Icon name="lucide:pencil"/> Редактировать</button><button class="sv-button sv-primary" type="button" :disabled="busy" @click="prepareTemplate(r.id)"><Icon name="lucide:play"/> Подготовить запуск</button><button class="sv-button" :disabled="busy" @click="openSharing(r.id)"><Icon name="lucide:share-2"/> Поделиться</button><button class="sv-button" type="button" :disabled="busy" @click="deleteTemplate(r.id)"><Icon name="lucide:trash-2"/> Удалить</button></div></article><h3>Доступные мне шаблоны</h3><article v-for="r in sharedTemplates" :key="r.id" class="sv-list-card"><div><strong>{{r.title}}</strong><p>{{r.description}}</p><small>Совместное редактирование</small></div><div class="sv-row sv-wrap"><button class="sv-button" :disabled="busy" @click="select(r.id,'constructor')">Редактировать</button><button class="sv-button sv-primary" type="button" :disabled="busy" @click="prepareTemplate(r.id)"><Icon name="lucide:play"/> Подготовить запуск</button></div></article><p v-if="!sharedTemplates.length" class="sv-muted">С вами пока не поделились шаблонами.</p></template>
       <template v-else><template v-if="tab==='mine'"><h3>Приглашения к опросам <span class="sv-tag">{{pendingCount}} ожидают ответа</span></h3><article v-for="r in available" :key="r.id" class="sv-list-card"><div><strong>{{r.title}}</strong><p>{{r.description}}</p><SurveyListMeta :survey="r"/></div><button class="sv-button sv-primary" :disabled="busy" @click="select(r.id,'answer')">Пройти опрос</button></article><p v-if="!available.length" class="sv-muted">Нет новых приглашений.</p><template v-if="catalog.available.some(r=>r.resultsShared)"><h3>Опубликованные итоги опросов</h3><article v-for="r in catalog.available.filter(r=>r.resultsShared&&matches(r))" :key="'results-'+r.id" class="sv-list-card"><div><strong>{{r.title}}</strong><SurveyListMeta :survey="r"/></div><button type="button" class="sv-button sv-primary" :disabled="busy" @click="openResults(r.id)"><Icon name="lucide:chart-column"/> Посмотреть результаты</button></article></template><h3>Пройденные опросы</h3><article v-for="r in completed" :key="r.id" class="sv-list-card"><div><strong>{{r.title}}</strong><p>{{r.description}}</p><SurveyListMeta :survey="r"/><small>Ответ принят · Только просмотр</small></div><button class="sv-button" :disabled="busy" @click="select(r.id,'answer')">Мои ответы</button></article><p v-if="!completed.length" class="sv-muted">Нет пройденных опросов.</p><h3 v-if="catalog.canCreate">Созданные мной опросы</h3></template><template v-if="catalog.canCreate">
        <article v-for="r in (tab==='launches'?runs:owned)" :key="r.id" class="sv-list-card"><div><strong>{{r.title}}</strong><p>{{r.description}}</p><SurveyListMeta :survey="r"/><small>{{AUDIENCES[r.audience]}}<template v-if="r.audienceCount"> · {{r.audienceCount}} чел.</template></small></div><div class="sv-row sv-wrap"><button class="sv-button" :disabled="busy" @click="select(r.id,'constructor')">Открыть</button><button v-if="r.state!=='DRAFT'" class="sv-button" :disabled="busy" @click="select(r.id,'reports')">Отчёт</button><button v-if="r.state!=='DRAFT'" class="sv-icon" title="Копировать ссылку" @click="copyLink(r.id)"><Icon name="lucide:link"/></button><button v-if="r.state==='CLOSED'&&r.canManage" class="sv-button" type="button" :disabled="busy" title="Удалить опрос из списка" @click="deleteRun(r.id)"><Icon name="lucide:trash-2"/> Удалить</button></div></article><p v-if="!(tab==='launches'?runs:owned).length" class="sv-muted">Нет опросов. Создайте новый или используйте шаблон.</p></template>
       </template>
      </div></section></div>
  </div>
 </section>
</template>

<style scoped>
.sv-run-report-item{display:grid;gap:4px;min-width:0}
.sv-run-report-item .sv-list-item{width:100%;min-width:0}
.sv-run-report-item>.sv-button{justify-self:end}
</style>
