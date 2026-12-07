<script setup lang="ts">
import { questionVisible, parseAnswers, type Answers, type SurveyDetail } from '~~/shared/utils/space-surveys';
const props=defineProps<{survey:SurveyDetail&{canRespond?:boolean};preview?:boolean}>();
const emit=defineEmits<{complete:[];back:[]}>();
const answers=ref<Answers>({}),busy=ref(false),error=ref(''),done=ref(false);
watch(()=>props.survey.id,()=>{answers.value={};done.value=false;error.value='';});
const visible=computed(()=>props.survey.draft.questions.filter(q=>questionVisible(q,answers.value)));
function toggle(id:string,option:string,checked:boolean){const current=answers.value[id];const list=Array.isArray(current)?current:[];answers.value[id]=checked?[...new Set([...list,option])]:list.filter(x=>x!==option);}
async function submit(){if(busy.value||done.value)return;error.value='';let valid:Answers;try{valid=parseAnswers(props.survey.draft.questions,answers.value);}catch(e){error.value=e instanceof Error?e.message:'Проверьте ответы.';return;}
 if(props.preview){done.value=true;return;}
 if(!props.survey.canRespond)return;
 busy.value=true;try{await $fetch(`/api/surveys/${props.survey.id}/answer`,{method:'POST',headers:{'x-space-survey':'1'},body:{answers:valid},retry:0});done.value=true;answers.value={};emit('complete');}catch(e:any){error.value=e?.data?.message||'Не удалось отправить ответы. Обновите список, чтобы проверить результат.';}finally{busy.value=false;}
}
</script>
<template>
 <section class="sv-panel sv-answer"><header class="sv-panel-head"><button class="sv-icon" type="button" title="Назад" @click="emit('back')"><Icon name="lucide:arrow-left"/></button><h2>{{preview?'Предпросмотр анкеты':'Прохождение опроса'}}</h2></header>
 <div class="sv-answer-body"><h2>{{survey.title}}</h2><p class="sv-pre">{{survey.description}}</p><div class="sv-info"><Icon name="lucide:shield-check"/><span>Ответы хранятся отдельно от отметок участия. Не указывайте в свободном тексте ФИО, контакты и конфиденциальные сведения. Участие добровольное.</span></div>
 <p v-if="done||(!preview&&survey.submitted)" class="sv-success">{{preview?'Проверка анкеты пройдена. Ничего не отправлено.':'Спасибо! Ваш ответ принят. Повторная отправка не требуется.'}}</p>
 <p v-else-if="!preview&&!survey.canRespond" class="sv-muted">Приём ответов недоступен или уже завершён.</p>
 <form v-else @submit.prevent="submit"><fieldset v-for="(q,i) in visible" :key="q.id" class="sv-answer-question" :disabled="busy"><legend>{{i+1}}. {{q.title}} <span v-if="q.required" class="sv-required">*</span></legend>
  <div v-if="q.type==='single'||q.type==='multi'" class="sv-fields">
   <label v-for="option in q.options" :key="option" class="sv-check"><input v-if="q.type==='single'" type="radio" :name="q.id" :checked="answers[q.id]===option" @change="answers[q.id]=option"/><input v-else type="checkbox" :checked="Array.isArray(answers[q.id])&&(answers[q.id] as string[]).includes(option)" @change="toggle(q.id,option,($event.target as HTMLInputElement).checked)"/>{{option}}</label>
  </div>
  <textarea v-else-if="q.type==='text'" :value="typeof answers[q.id]==='string'?answers[q.id]:''" rows="3" maxlength="2000" :aria-label="q.title" placeholder="Ваш ответ" @input="answers[q.id]=($event.target as HTMLTextAreaElement).value"/>
  <div v-else class="sv-rating-answer"><label v-for="n in 5" :key="n" class="sv-check"><input type="radio" :name="q.id" :checked="answers[q.id]===n" @change="answers[q.id]=n"/>{{n}}</label></div>
 </fieldset><p v-if="error" role="alert" class="sv-error">{{error}}</p><button class="sv-button sv-primary" type="submit" :disabled="busy">{{busy?'Отправка…':preview?'Проверить ответы':'Отправить ответы'}}</button></form>
 </div></section>
</template>
