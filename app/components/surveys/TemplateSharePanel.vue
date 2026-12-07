<script setup lang="ts">
type Employee={id:number;name:string;department:string;hasEmail:boolean;active:boolean;mailState:string|null};
type Catalog={revision:number;editors:Employee[];people:Employee[];more:boolean};
type Result={revision:number;added:number;removed:number;queued:number;withoutEmail:number};
const props=defineProps<{surveyId:number;revision:number}>();
const emit=defineEmits<{close:[];saved:[Result]}>();
const selected=ref<Employee[]>([]),people=ref<Employee[]>([]),search=ref(''),sendEmail=ref(true),loading=ref(true),saving=ref(false),loaded=ref(false),stale=ref(false),more=ref(false),error=ref('');
const {user,loggedIn}=useUserSession();
const identity=()=>loggedIn.value?user.value?.id:null;
let sequence=0,disposed=false,controller:AbortController|undefined;
const statuses:Record<string,string>={PENDING:'В очереди',SENDING:'Отправляется',SENT:'Принято SMTP',SKIPPED:'Пропущено',FAILED:'Отклонено SMTP',UNKNOWN:'Не подтверждено'};
const checked=(id:number)=>selected.value.some(p=>p.id===id);
function toggle(p:Employee){if(saving.value)return;if(checked(p.id)){selected.value=selected.value.filter(x=>x.id!==p.id);return;}if(!p.active||selected.value.length>=30)return;selected.value=[...selected.value,p];}
async function load(initial=false){
 const token=++sequence,uid=identity();if(!uid)return;controller?.abort();const current=new AbortController();controller=current;loading.value=true;error.value='';
 try{const result=await $fetch<Catalog>(`/api/surveys/${props.surveyId}/shares`,{query:{search:search.value.trim()},signal:current.signal,retry:0});
 if(disposed||token!==sequence||identity()!==uid)return;
 if(result.revision!==props.revision){stale.value=true;error.value='Шаблон изменился. Закройте панель и откройте шаблон заново.';return;}
 if(initial||!loaded.value)selected.value=result.editors;
 people.value=result.people;more.value=result.more;loaded.value=true;
 }catch(e:any){if(!disposed&&token===sequence&&!current.signal.aborted)error.value=e?.data?.message||'Не удалось загрузить список сотрудников.';}
 finally{if(token===sequence)loading.value=false;}
}
async function apply(){
 if(saving.value||loading.value||!loaded.value||stale.value||selected.value.some(p=>!p.active))return;
 const uid=identity();if(!uid)return;saving.value=true;error.value='';
 try{const result=await $fetch<Result>(`/api/surveys/${props.surveyId}/shares`,{method:'POST',headers:{'x-space-survey':'1'},body:{revision:props.revision,editorIds:selected.value.map(p=>p.id),sendEmail:sendEmail.value},retry:0});if(!disposed&&uid===identity())emit('saved',result);}
 catch(e:any){if(!disposed&&uid===identity()){if(Number(e?.statusCode??e?.status)===409)stale.value=true;error.value=e?.data?.message||'Не удалось сохранить доступ.';}}
 finally{saving.value=false;}
}
onMounted(()=>void load(true));onBeforeUnmount(()=>{disposed=true;sequence++;controller?.abort();});
</script>
<template>
 <section class="sv-panel sv-template-share" aria-label="Доступ к шаблону">
  <header class="sv-panel-head"><Icon name="lucide:share-2"/><h2>Поделиться шаблоном</h2><span class="sv-spacer"/><button type="button" class="sv-icon" title="Закрыть" aria-label="Закрыть" :disabled="saving" @click="emit('close')"><Icon name="lucide:x"/></button></header>
  <div class="sv-share-body">
   <p class="sv-muted">Выбранные сотрудники смогут редактировать общий шаблон. Опросы и ответы участников остаются закрытыми. Удаление сотрудника из списка отзывает доступ.</p>
   <p v-if="error" class="sv-error" role="alert">{{error}}</p>
   <form class="sv-row sv-wrap" @submit.prevent="load()"><input v-model="search" class="sv-search" maxlength="120" aria-label="Фамилия или логин сотрудника" placeholder="Фамилия или логин (от 2 букв)" :disabled="saving"/><button type="submit" class="sv-button" :disabled="saving||loading||stale||search.trim().length<2"><Icon name="lucide:search"/> Найти</button></form>
   <p v-if="loading" role="status" class="sv-muted">Загрузка…</p>
   <div v-if="people.length" class="sv-share-results"><label v-for="person in people" :key="person.id" class="sv-check sv-share-person"><input type="checkbox" :checked="checked(person.id)" :disabled="saving||stale||(!checked(person.id)&&selected.length>=30)" @change="toggle(person)"/><span><strong>{{person.name}}</strong><small>{{person.department}}<template v-if="!person.hasEmail"> · Нет email</template></small></span></label></div>
   <p v-else-if="!loading&&loaded&&search.trim().length>=2" class="sv-muted">Сотрудники не найдены.</p>
   <small v-if="more" class="sv-muted">Показаны первые 50 сотрудников. Уточните поиск.</small>
   <div class="sv-share-selected"><strong>Редакторы шаблона: {{selected.length}} / 30</strong><p v-if="!selected.length" class="sv-muted">Доступ пока есть только у автора.</p>
    <div v-for="person in selected" :key="person.id" class="sv-share-person sv-share-editor"><span><strong>{{person.name}}</strong><small>{{person.department}}<template v-if="!person.active"> · Учётная запись недоступна — удалите из списка</template><template v-else-if="!person.hasEmail"> · Нет email</template><template v-else-if="person.mailState"> · {{statuses[person.mailState]||person.mailState}}</template></small></span><button type="button" class="sv-icon" :title="'Отозвать доступ: '+person.name" :aria-label="'Убрать '+person.name" :disabled="saving||stale" @click="toggle(person)"><Icon name="lucide:x"/></button></div>
   </div>
   <label class="sv-check"><input v-model="sendEmail" type="checkbox" :disabled="saving||stale"/> Отправить ссылку на электронную почту</label>
   <small class="sv-muted">Только ссылка, без вопросов и ответов. Это ручная отправка. Ранее принятые SMTP письма повторно не отправляются.</small>
  </div>
  <footer class="sv-editor-actions"><span class="sv-spacer"/><button type="button" class="sv-button" :disabled="saving" @click="emit('close')">Отмена</button><button type="button" class="sv-button sv-primary" :disabled="saving||loading||!loaded||stale||selected.some(p=>!p.active)" @click="apply"><Icon name="lucide:share-2"/> {{saving?'Сохранение…':'Сохранить доступ'}}</button></footer>
 </section>
</template>
