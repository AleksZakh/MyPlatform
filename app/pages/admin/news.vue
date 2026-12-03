<script setup lang="ts">
import ReleaseNewsPublisher from '~/components/news/ReleaseNewsPublisher.vue';
import { NEWS_CATEGORIES, NEWS_AUDIENCES, NEWS_STATUSES, newsDate, parseNewsMoscowTime, parseNewsInput, type AdminNews, type AdminNewsList, type NewsInput, type NewsStatus } from '~~/shared/utils/space-news';
useSeoMeta({title:'Space — управление новостями'});
function initial():NewsInput{return {title:'',summary:'',body:'',category:'UPDATE',audience:'EMPLOYEES',departmentId:null,groupIds:[],status:'DRAFT',publishAt:null,isPinned:false};}
const draft=ref<NewsInput>(initial()), chosen=ref<Pick<AdminNews,'id'|'revision'>|null>(null), dateText=ref(''), preview=ref(false);
const data=ref<AdminNewsList|null>(null),page=ref(1),search=ref(''),loading=ref(false),saving=ref(false),error=ref(''),notice=ref('');
const {user,loggedIn}=useUserSession();
const identity=()=>loggedIn.value?user.value?.id:null;
const pages=computed(()=>Math.max(1,Math.ceil((data.value?.total??0)/20)));
const groupSearch=ref('');
const groupChoices=computed(()=>{
  const selected=new Set(draft.value.groupIds);
  const query=groupSearch.value.trim().toLocaleLowerCase('ru-RU');
  const catalog=data.value?.groups||[];
  const missing=[...selected].filter(id=>!catalog.some(group=>group.id===id)).map(id=>({id,name:`Группа #${id} (удалена)`,isActive:false}));
  return [...missing,...catalog.filter(group=>selected.has(group.id)||(group.isActive&&group.name.toLocaleLowerCase('ru-RU').includes(query)))];
});
function changeAudience(){draft.value.departmentId=null;draft.value.groupIds=[];groupSearch.value='';}
function audienceLabel(item:AdminNews){
  if(item.audience==='SPACE_GROUP')return `Группы Space: ${item.groups.map(group=>group.name+(group.isActive?'':' (отключена)')).join(', ')||'группы не выбраны'}`;
  return item.departmentName||NEWS_AUDIENCES[item.audience];
}
const previewAudience=computed(()=>draft.value.audience==='SPACE_GROUP'
  ? `Группы Space: ${groupChoices.value.filter(group=>draft.value.groupIds.includes(group.id)).map(group=>group.name+(group.isActive?'':' (недоступна)')).join(', ')||'группы не выбраны'}`
  : draft.value.audience==='DEPARTMENT'
    ? (data.value?.departments.find(dep=>dep.id===draft.value.departmentId)?.name||'Подразделение не выбрано')
    : NEWS_AUDIENCES[draft.value.audience]);
let controller:AbortController|undefined,seq=0,disposed=false;
async function load(){
  const token=++seq,uid=identity();controller?.abort();error.value='';
  if(!uid||disposed){data.value=null;loading.value=false;return;}
  const current=new AbortController();controller=current;loading.value=true;
  try{const result=await $fetch<AdminNewsList>('/api/admin/news',{query:{page:page.value,search:search.value},signal:current.signal,retry:0});if(token===seq&&!disposed&&uid===identity()){data.value=result;page.value=result.page;}}
  catch(e:any){if(token===seq&&!disposed&&!current.signal.aborted)error.value=e?.statusCode===403?'Недостаточно прав для управления новостями.':'Не удалось загрузить публикации.';}
  finally{if(token===seq&&!disposed)loading.value=false;}
}
function reset(){chosen.value=null;draft.value=initial();groupSearch.value='';dateText.value='';notice.value='';error.value='';preview.value=false;}
function edit(item:AdminNews){
  const {id,revision,updatedAt,departmentName,groups,...values}=item;chosen.value={id,revision};draft.value={...values,groupIds:[...values.groupIds]};groupSearch.value='';dateText.value=item.publishAt?newsDate(item.publishAt,true):'';notice.value='';error.value='';preview.value=false;
}
function statusLabel(item:AdminNews){return item.status==='PUBLISHED'&&item.publishAt&&Date.parse(item.publishAt)>Date.now()?'Запланировано':NEWS_STATUSES[item.status];}
async function save(status:NewsStatus){
  if(saving.value||!data.value)return;const uid=identity();if(!uid)return;error.value='';notice.value='';
  const time=dateText.value.trim()?parseNewsMoscowTime(dateText.value):null;
  if(dateText.value.trim()&&!time){error.value='Укажите корректную дату и время: дд.мм.гггг чч:мм:сс (МСК).';return;}
  const input=parseNewsInput({...draft.value,status,departmentId:draft.value.audience==='DEPARTMENT'?draft.value.departmentId:null,groupIds:draft.value.audience==='SPACE_GROUP'?draft.value.groupIds:[],publishAt:time});
  if(!input){error.value='Заполните заголовок, текст и аудиторию.';return;}
  if(status==='ARCHIVED'&&!chosen.value)return;
  saving.value=true;
  try{
    const result=await $fetch<AdminNews>('/api/admin/news',{method:'POST',headers:{'x-space-news':'1'},body:{...input,...(chosen.value||{})},retry:0});
    if(disposed||uid!==identity())return;
    edit(result);page.value=1;await load();notice.value=status==='PUBLISHED'?(result.publishAt&&Date.parse(result.publishAt)>Date.now()?'Публикация запланирована.':'Новость опубликована.'):status==='ARCHIVED'?'Новость перенесена в архив.':'Черновик сохранён.';
  }catch(e:any){if(!disposed&&uid===identity())error.value=e?.statusCode===409?'Новость изменена другим администратором. Обновите список и откройте её заново.':e?.data?.message||'Не удалось сохранить публикацию.';}
  finally{saving.value=false;}
}
function go(n:number){if(n>=1&&n<=pages.value){page.value=n;void load();}}
onMounted(()=>{watch(identity,()=>{data.value=null;page.value=1;search.value='';reset();void load();},{immediate:true});});onBeforeUnmount(()=>{disposed=true;controller?.abort();});
</script>
<template>
  <section class="sn-page sn-admin"><header class="sn-admin-heading"><div><NuxtLink to="/admin" class="sn-back">Инструменты /</NuxtLink><h1>Управление новостями</h1><p>Корпоративная лента и информация об обновлениях Space.</p></div><NuxtLink to="/news" class="sn-button">Открыть ленту</NuxtLink></header>
    <p v-if="error" class="sn-error" role="alert">{{error}}</p><p v-if="notice" class="sn-notice" role="status">{{notice}}</p>
    <!-- SPACE_ERGONOMICS_STAGE7_V1 -->
    <ReleaseNewsPublisher :disabled="saving||loading||!data" @published="page=1;load()" />
    <div class="sn-admin-grid">
      <section class="sn-solid-panel sn-admin-list"><header class="sn-page-top"><h2>Публикации</h2><button class="sn-button sn-primary" :disabled="saving||!data" @click="reset"><Icon name="lucide:plus" /> Новая</button></header>
        <form class="sn-page-top" @submit.prevent="page=1;load()"><input v-model="search" maxlength="180" aria-label="Поиск публикаций" placeholder="Поиск по заголовку" /><button class="sn-button" :disabled="loading||saving">Найти</button></form>
        <p v-if="loading&&!data" role="status">Загрузка…</p><p v-else-if="data&&!data.items.length" class="sn-empty">Публикаций пока нет.</p>
        <button v-for="item in data?.items || []" :key="item.id" type="button" class="sn-admin-row" :aria-pressed="chosen?.id===item.id" :disabled="saving" @click="edit(item)"><span class="sn-meta">{{statusLabel(item)}} · {{newsDate(item.publishAt)}}</span><strong>{{item.title}}</strong><small>{{NEWS_CATEGORIES[item.category]}} · {{audienceLabel(item)}}</small></button>
        <div v-if="pages>1" class="sn-pagination"><button class="sn-button" :disabled="page===1||loading||saving" @click="go(page-1)">Назад</button><span>{{page}} / {{pages}}</span><button class="sn-button" :disabled="page===pages||loading||saving" @click="go(page+1)">Вперёд</button></div>
      </section>
      <section class="sn-solid-panel"><header class="sn-page-top"><h2>{{chosen?'Редактирование публикации':'Новая публикация'}}</h2><button class="sn-button" :disabled="!data||saving" @click="preview=!preview">{{preview?'К редактору':'Предпросмотр'}}</button></header>
        <article v-if="preview" class="sn-preview"><div class="sn-meta">{{NEWS_CATEGORIES[draft.category]}} · {{dateText||'Дата публикации'}}</div><p class="sn-help">Аудитория: {{ previewAudience }}</p><h1>{{draft.title||'Заголовок'}}</h1><p>{{draft.summary}}</p><div class="sn-prose">{{draft.body||'Текст публикации'}}</div></article>
        <div v-else class="sn-editor"><fieldset :disabled="saving||!data"><label class="sn-field">Заголовок <input v-model="draft.title" maxlength="180" required /></label>
          <div class="sn-form-grid"><label class="sn-field">Категория<select v-model="draft.category"><option v-for="(label,key) in NEWS_CATEGORIES" :key="key" :value="key">{{label}}</option></select></label><label class="sn-field">Аудитория<select v-model="draft.audience" @change="changeAudience"><option v-for="(label,key) in NEWS_AUDIENCES" :key="key" :value="key">{{label}}</option></select></label></div>
          <label v-if="draft.audience==='DEPARTMENT'" class="sn-field">Подразделение<select v-model="draft.departmentId" required><option :value="null">Выберите подразделение</option><option v-for="dep in data?.departments||[]" :key="dep.id" :value="dep.id">{{dep.name}}</option></select></label>
          <div v-if="draft.audience==='SPACE_GROUP'" class="sn-group-picker">
            <div class="sn-page-top"><strong>Группы Space</strong><small class="sn-help">Выбрано: {{ draft.groupIds.length }}</small></div>
            <label class="sn-field">Поиск группы<input v-model="groupSearch" placeholder="Название группы" /></label>
            <div class="sn-group-options" role="group" aria-label="Группы получателей">
              <label v-for="group in groupChoices" :key="group.id" class="sn-check">
                <input v-model="draft.groupIds" type="checkbox" :value="group.id" :disabled="!group.isActive&&!draft.groupIds.includes(group.id)" />
                <span>{{ group.name }}<small v-if="!group.isActive" class="sn-help"> (отключена)</small></span>
              </label>
              <p v-if="!groupChoices.length" class="sn-empty">Нет подходящих активных групп.</p>
            </div>
            <p class="sn-help">Новость увидят участники хотя бы одной выбранной группы, включая внешние учётные записи, если они входят в эту группу. Состав проверяется сервером при загрузке и открытии новостей.</p>
          </div>
          <label class="sn-field">Краткое описание (до 500 символов)<textarea v-model="draft.summary" maxlength="500" rows="3"></textarea></label>
          <label class="sn-field">Текст новости (до 12 000 символов)<textarea v-model="draft.body" maxlength="12000" rows="9" required></textarea></label>
          <label class="sn-field">Дата публикации, московское время<input v-model="dateText" placeholder="дд.мм.гггг чч:мм:сс" maxlength="19" /><small>Пустое поле — опубликование сразу после нажатия кнопки.</small></label>
          <label class="sn-check"><input v-model="draft.isPinned" type="checkbox" /> Закрепить в верхней части ленты</label>
        </fieldset></div>
        <div class="sn-editor-actions"><button type="button" class="sn-button" :disabled="saving||!data" @click="save('DRAFT')">{{draft.status==='PUBLISHED'?'Снять с публикации / в черновик':'Сохранить черновик'}}</button><button type="button" class="sn-button sn-primary" :disabled="saving||!data" @click="save('PUBLISHED')">{{saving?'Сохранение…':'Опубликовать / запланировать'}}</button><button v-if="chosen&&draft.status!=='ARCHIVED'" type="button" class="sn-button" :disabled="saving||!data" @click="save('ARCHIVED')">В архив</button></div>
        <p class="sn-help">Перенос в архив и сохранение черновика скрывают новость из ленты. Текст отображается без HTML. Отметки прочтения сохраняются при редактировании.</p>
      </section>
    </div>
  </section>
</template>
<style scoped>
.sn-group-picker{min-width:0;display:grid;gap:.45rem;padding:.65rem;border:1px solid var(--sn-line);border-radius:6px;}
.sn-group-picker strong{font-size:.84rem;}
.sn-group-options{display:grid;gap:.25rem;max-height:12rem;overflow:auto;scrollbar-width:thin;overscroll-behavior:contain;}
.sn-group-options .sn-check{padding:.25rem .15rem;align-items:flex-start;overflow-wrap:anywhere;}
.sn-group-options .sn-check input{margin-top:.18rem;}
</style>
