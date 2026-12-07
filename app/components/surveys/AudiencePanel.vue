<script setup lang="ts">
import { surveyMoscowPickerValue,surveyMoscowPickerText,type SurveyDraft } from '~~/shared/utils/space-surveys';
const props=defineProps<{draft:SurveyDraft;departments:{id:number;name:string}[];groups:{id:number;name:string}[];canNotify:boolean;readonly:boolean;audienceCount?:number}>();
const start=defineModel<string>('start',{required:true});
const end=defineModel<string>('end',{required:true});
const search=ref('');
const dateError=ref('');
function setCalendar(which:'start'|'end',event:Event){
 if(props.readonly)return;
 const input=event.target as HTMLInputElement;
 try{if(input.validity.badInput||!input.validity.valid)throw Error('Invalid calendar value');const text=surveyMoscowPickerText(input.value);if(which==='start')start.value=text;else end.value=text;dateError.value='';}
 catch{dateError.value='Некорректная дата. Введите её вручную.';input.value=surveyMoscowPickerValue(which==='start'?start.value:end.value);}
}
watch([start,end],()=>{dateError.value='';});
const choices=[{key:'ALL',label:'Все сотрудники'},{key:'USERS',label:'Пользователи Space'},{key:'NON_USERS',label:'Пока не пользуются Space'},{key:'DEPARTMENT',label:'Отделы'},{key:'SPACE_GROUP',label:'Группы Space'},{key:'EXTERNAL',label:'Все внешние пользователи'},{key:'EXTERNAL_GROUP',label:'Внешние пользователи выбранных групп'}] as const;
const selected=computed(()=>props.draft.audience==='DEPARTMENT'?props.draft.departmentIds:props.draft.groupIds);
const catalog=computed(()=>props.draft.audience==='DEPARTMENT'?props.departments:props.groups);
const filtered=computed(()=>catalog.value.filter(v=>selected.value.includes(v.id)||v.name.toLocaleLowerCase('ru-RU').includes(search.value.toLocaleLowerCase('ru-RU'))));
function selectAudience(v:SurveyDraft['audience']){props.draft.audience=v;props.draft.departmentIds=[];props.draft.groupIds=[];search.value='';}
function toggle(id:number,checked:boolean){const items=selected.value;if(checked){if(!items.includes(id))items.push(id);}else{const i=items.indexOf(id);if(i>=0)items.splice(i,1);}}
</script>
<template>
  <section class="sv-panel sv-audience"><header class="sv-panel-head"><Icon name="lucide:users-round"/><h2>Аудитория и запуск</h2></header>
    <div class="sv-audience-grid">
      <fieldset :disabled="readonly" class="sv-fields"><legend>Аудитория опроса</legend>
        <label v-for="a in choices" :key="a.key" class="sv-check"><input type="radio" name="sv-audience" :checked="draft.audience===a.key" @change="selectAudience(a.key)"/>{{a.label}}</label>
        <p v-if="['USERS','NON_USERS'].includes(draft.audience)" class="sv-muted sv-small">По зарегистрированной активности за 30 дней. При неполных журналах это приблизительная группа.</p>
        <div v-if="['DEPARTMENT','SPACE_GROUP','EXTERNAL_GROUP'].includes(draft.audience)" class="sv-picker">
          <input v-model="search" aria-label="Поиск по аудитории" placeholder="Найти…"/>
          <label v-for="item in filtered" :key="item.id" class="sv-check"><input type="checkbox" :checked="selected.includes(item.id)" @change="toggle(item.id,($event.target as HTMLInputElement).checked)"/>{{item.name}}</label>
          <p v-if="!filtered.length" class="sv-muted">Ничего не найдено.</p><small>Выбрано: {{selected.length}}</small>
        </div>
        <p class="sv-small sv-muted">{{readonly?`Аудитория запуска: ${audienceCount||0} чел.`:(draft.audience==='EXTERNAL'||draft.audience==='EXTERNAL_GROUP'?'Состав фиксируется при запуске. Только активные внешние учётные записи; для групп — прямое членство.':'Состав фиксируется при запуске. Только сотрудники с доменной учётной записью в Space.')}}</p>
      </fieldset>
      <fieldset :disabled="readonly" class="sv-fields"><legend>Параметры запуска</legend>
        <label class="sv-field">Дата начала (МСК)<input type="datetime-local" step="60" :value="surveyMoscowPickerValue(start)" @change="setCalendar('start',$event)"/><small>{{start||'Сразу после запуска'}}</small></label>
        <button v-if="start&&!readonly" class="sv-button sv-start-now" type="button" @click="start=''"><Icon name="lucide:clock"/> Начать сразу</button>
        <label class="sv-field"><span>Дата окончания (МСК) <span class="sv-required">*</span></span><input type="datetime-local" step="60" :value="surveyMoscowPickerValue(end)" @change="setCalendar('end',$event)"/><small>{{end||'Укажите окончание опроса'}}</small></label>
        <details v-if="!readonly" class="sv-manual-dates"><summary>Ввести даты вручную</summary>
          <label class="sv-field">Начало (МСК)<input v-model="start" placeholder="дд.мм.гггг чч:мм" maxlength="16"/></label>
          <label class="sv-field">Окончание (МСК)<input v-model="end" placeholder="дд.мм.гггг чч:мм" maxlength="16"/></label>
        </details>
        <small v-if="dateError" class="sv-error" role="alert">{{dateError}}</small>
        <small class="sv-muted">Срок от 1 часа до 180 дней. Все даты — московское время, независимо от часового пояса устройства.</small>
        <div class="sv-info sv-small"><Icon name="lucide:messages-square"/> Приглашение в мессенджере будет поставлено в очередь при запуске. Доставка — с даты начала, только участникам.</div>
        <label class="sv-check"><input v-model="draft.notifyLaunch" type="checkbox" :disabled="!canNotify"/>Уведомить по почте о запуске опроса</label>
        <label class="sv-check"><input v-model="draft.notifyReminder" type="checkbox" :disabled="!canNotify"/>Напомнить о прохождении</label>
        <label class="sv-check"><input v-model="draft.notifyResults" type="checkbox" :disabled="!canNotify"/>Уведомить о завершении (личные ответы)</label>
        <small class="sv-muted">{{canNotify?'Письма через Space Mail с учётом почтовых предпочтений. Приглашение — с даты начала; одно напоминание в середине срока.':'Почтовые рассылки доступны системному администратору. Опрос всё равно появится у выбранной аудитории.'}}</small>
      </fieldset>
    </div>
  </section>
</template>
