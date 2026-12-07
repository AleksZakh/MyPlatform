<script setup lang="ts">
import { questionVisible, parseAnswers, parseComments, COMMENT_LIMIT, type Answers, type Comments, type SurveyDetail } from '~~/shared/utils/space-surveys';
const props=defineProps<{survey:SurveyDetail&{canRespond?:boolean};preview?:boolean}>();
const emit=defineEmits<{complete:[];back:[]}>();
const answers=ref<Answers>({}),comments=ref<Comments>({}),busy=ref(false),error=ref(''),done=ref(false);
let disposed=false;onBeforeUnmount(()=>{disposed=true;});
const {user}=useUserSession();
const readOnly=computed(()=>!props.preview&&(props.survey.submitted||done.value));
watch(()=>[props.survey.id,props.survey.submitted,props.survey.receipt] as const,()=>{answers.value=props.survey.receipt?JSON.parse(JSON.stringify(props.survey.receipt.answers)):{};comments.value=props.survey.receipt?{...props.survey.receipt.comments}:{};done.value=false;error.value='';},{immediate:true});
const visible=computed(()=>props.survey.draft.questions.filter(q=>questionVisible(q,answers.value)));
function toggle(id:string,option:string,checked:boolean){const current=answers.value[id];const list=Array.isArray(current)?current:[];answers.value[id]=checked?[...new Set([...list,option])]:list.filter(x=>x!==option);}
async function submit(){if(busy.value||done.value||readOnly.value)return;error.value='';let valid:Answers,notes:Comments;try{valid=parseAnswers(props.survey.draft.questions,answers.value);notes=parseComments(props.survey.draft.questions,valid,comments.value);}catch(e){error.value=e instanceof Error?e.message:'Проверьте ответы.';return;}
 if(props.preview){done.value=true;return;}
 if(!props.survey.canRespond)return;
 const uid=user.value?.id,id=props.survey.id;busy.value=true;try{await $fetch(`/api/surveys/${props.survey.id}/answer`,{method:'POST',headers:{'x-space-survey':'1'},body:{answers:valid,comments:notes},retry:0});if(disposed||uid!==user.value?.id||id!==props.survey.id)return;done.value=true;answers.value=valid;comments.value=notes;emit('complete');}catch(e:any){error.value=e?.data?.message||'Не удалось отправить ответы. Обновите список, чтобы проверить результат.';}finally{busy.value=false;}
}
</script>
<template>
 <section class="sv-panel sv-answer"><header class="sv-panel-head"><button class="sv-icon" type="button" title="Назад" @click="emit('back')"><Icon name="lucide:arrow-left"/></button><h2>{{preview?'Предпросмотр анкеты':readOnly?'Мои ответы':'Прохождение опроса'}}</h2></header>
 <div class="sv-answer-body"><h2>{{survey.title}}</h2><p class="sv-pre">{{survey.description}}</p><div class="sv-info"><Icon name="lucide:shield-check"/><span>В отчёте автора ответы обезличены. Для просмотра вами сохраняется отдельная личная копия ответов. Она не доступна автору через отчёт, но может быть доступна администраторам инфраструктуры и БД. Не указывайте ФИО, контакты и конфиденциальные сведения. Участие добровольное.</span></div>
 <p v-if="preview&&done" class="sv-success">Проверка анкеты пройдена. Ничего не отправлено.</p>
 <template v-else-if="readOnly">
  <p class="sv-success">Ответ принят. Изменение и повторная отправка невозможны.</p>
  <p v-if="!done&&!survey.receipt" class="sv-info">Опрос пройден до обновления. Личная копия не сохранялась, а обезличенные ответы невозможно сопоставить с сотрудником.</p>
  <template v-else><section v-for="(q,i) in visible" :key="q.id" class="sv-answer-question sv-receipt"><h3>{{i+1}}. {{q.title}}</h3>
   <p v-if="Array.isArray(answers[q.id])" class="sv-pre">{{(answers[q.id] as string[]).join('\n')}}</p><p v-else class="sv-pre">{{answers[q.id]??'Нет ответа'}}</p>
   <div v-if="q.allowComment" class="sv-comment-receipt"><small class="sv-muted">Комментарий</small><p class="sv-pre">{{comments[q.id]||'Нет комментария'}}</p></div>
  </section></template>
 </template>
 <p v-else-if="!preview&&!survey.canRespond" class="sv-muted">Приём ответов недоступен или уже завершён.</p>
 <form v-else @submit.prevent="submit"><fieldset v-for="(q,i) in visible" :key="q.id" class="sv-answer-question" :disabled="busy"><legend>{{i+1}}. {{q.title}} <span v-if="q.required" class="sv-required">*</span></legend>
  <div v-if="q.type==='single'||q.type==='multi'" class="sv-fields">
   <label v-for="option in q.options" :key="option" class="sv-check"><input v-if="q.type==='single'" type="radio" :name="q.id" :checked="answers[q.id]===option" @change="answers[q.id]=option"/><input v-else type="checkbox" :checked="Array.isArray(answers[q.id])&&(answers[q.id] as string[]).includes(option)" @change="toggle(q.id,option,($event.target as HTMLInputElement).checked)"/>{{option}}</label>
  </div>
  <textarea v-else-if="q.type==='text'" :value="typeof answers[q.id]==='string'?answers[q.id]:''" rows="3" maxlength="2000" :aria-label="q.title" placeholder="Ваш ответ" @input="answers[q.id]=($event.target as HTMLTextAreaElement).value"/>
  <div v-else class="sv-rating-answer"><label v-for="n in 5" :key="n" class="sv-check"><input type="radio" :name="q.id" :checked="answers[q.id]===n" @change="answers[q.id]=n"/>{{n}}</label></div>
  <label v-if="q.allowComment" class="sv-field sv-comment-field">Комментарий (необязательно)<textarea v-model="comments[q.id]" rows="2" :maxlength="COMMENT_LIMIT" placeholder="При желании поясните свой ответ"/><small class="sv-muted">{{(comments[q.id]||'').length}} / {{COMMENT_LIMIT}}</small></label>
 </fieldset><p v-if="error" role="alert" class="sv-error">{{error}}</p><button class="sv-button sv-primary" type="submit" :disabled="busy">{{busy?'Отправка…':preview?'Проверить ответы':'Отправить ответы'}}</button></form>
 </div></section>
</template>
