<script setup lang="ts">
import { QUESTION_TYPES, type Question, type QuestionType } from '~~/shared/utils/space-surveys';
const props=defineProps<{question:Question;index:number;questions:Question[];readonly:boolean}>();
const emit=defineEmits<{remove:[];duplicate:[];move:[number];drag:[];drop:[];dragEnd:[]}>();
const sources=computed(()=>props.questions.slice(0,props.index).filter(q=>q.type==='single'&&!q.condition));
const conditionSource=computed(()=>sources.value.find(q=>q.id===props.question.condition?.questionId));
function changeType(t:QuestionType){props.question.type=t;props.question.options=['single','multi'].includes(t)?['Вариант 1','Вариант 2']:[];for(const q of props.questions)if(q.condition?.questionId===props.question.id)q.condition=null;}
function changeSource(id:string){const source=sources.value.find(q=>q.id===id);props.question.condition=source?{questionId:id,equals:source.options[0]||''}:null;}
function editOption(i:number,v:string){const old=props.question.options[i];props.question.options[i]=v;for(const q of props.questions)if(q.condition?.questionId===props.question.id&&q.condition.equals===old)q.condition.equals=v;}
function removeOption(i:number){const old=props.question.options[i];props.question.options.splice(i,1);for(const q of props.questions)if(q.condition?.questionId===props.question.id&&q.condition.equals===old)q.condition=null;}
</script>
<template>
  <article class="sv-question" @dragover="!readonly&&$event.preventDefault()" @drop.prevent="emit('drop')">
    <div class="sv-question-head"><span class="sv-drag" aria-hidden="true" :draggable="!readonly" title="Перетащить вопрос" @dragstart="if($event.dataTransfer){$event.dataTransfer.effectAllowed='move';$event.dataTransfer.setData('text/plain',question.id)};emit('drag')" @dragend="emit('dragEnd')"><Icon name="lucide:grip-vertical"/></span><span class="sv-number">{{index+1}}</span>
      <input v-model="question.title" :disabled="readonly" class="sv-question-title" maxlength="500" :aria-label="`Текст вопроса ${index+1}`"/>
      <span v-if="question.required" class="sv-required" aria-label="Обязательный вопрос">*</span>
      <select :value="question.type" :disabled="readonly" aria-label="Тип вопроса" @change="changeType(($event.target as HTMLSelectElement).value as QuestionType)"><option v-for="(label,key) in QUESTION_TYPES" :key="key" :value="key">{{label}}</option></select>
      <button v-if="!readonly" type="button" class="sv-icon" title="Дублировать вопрос" aria-label="Дублировать вопрос" @click="emit('duplicate')"><Icon name="lucide:copy"/></button>
      <button v-if="!readonly" type="button" class="sv-icon" title="Удалить вопрос" aria-label="Удалить вопрос" @click="emit('remove')"><Icon name="lucide:trash-2"/></button>
    </div>
    <div class="sv-question-body">
      <div v-if="['single','multi'].includes(question.type)" class="sv-option-grid">
        <div v-for="(option,i) in question.options" :key="i" class="sv-option"><span class="sv-choice-symbol" :class="{round:question.type==='single'}" aria-hidden="true"></span><input :value="option" :disabled="readonly" maxlength="200" :aria-label="`Вариант ${i+1}`" @input="editOption(i,($event.target as HTMLInputElement).value)"/><button v-if="!readonly&&question.options.length>2" class="sv-icon sv-option-remove" type="button" title="Удалить вариант" :aria-label="`Удалить вариант ${i+1}`" @click="removeOption(i)"><Icon name="lucide:x"/></button></div>
        <button v-if="!readonly&&question.options.length<30" class="sv-link" type="button" @click="question.options.push('Новый вариант '+(question.options.length+1))"><Icon name="lucide:plus"/> Вариант ответа</button>
      </div>
      <textarea v-else-if="question.type==='text'" disabled placeholder="Поле для развёрнутого ответа сотрудника" rows="1"/>
      <div v-else class="sv-rating-preview"><small>Совсем неудобно</small><span v-for="n in 5" :key="n"><i/>{{n}}</span><small>Очень удобно</small></div>
      <label class="sv-check sv-comment-setting"><input v-model="question.allowComment" type="checkbox" :disabled="readonly"/>Разрешить необязательный комментарий</label>
      <details v-if="!readonly" class="sv-question-extra"><summary>Параметры вопроса</summary>
        <div class="sv-row"><label class="sv-check"><input v-model="question.required" type="checkbox"/>Обязательный ответ</label><button class="sv-icon" type="button" :disabled="index===0" title="Выше" aria-label="Переместить вверх" @click="emit('move',-1)"><Icon name="lucide:arrow-up"/></button><button class="sv-icon" type="button" :disabled="index===questions.length-1" title="Ниже" aria-label="Переместить вниз" @click="emit('move',1)"><Icon name="lucide:arrow-down"/></button></div>
        <label class="sv-field">Показывать при ответе на вопрос<select :value="question.condition?.questionId||''" @change="changeSource(($event.target as HTMLSelectElement).value)"><option value="">Всегда</option><option v-for="s in sources" :key="s.id" :value="s.id">{{s.title}}</option></select></label>
        <label v-if="question.condition&&conditionSource" class="sv-field">Если выбран вариант<select v-model="question.condition.equals"><option v-for="o in conditionSource.options" :key="o">{{o}}</option></select></label>
      </details>
      <small v-else-if="question.condition" class="sv-muted">Условный вопрос: {{question.condition.equals}}</small>
    </div>
  </article>
</template>
