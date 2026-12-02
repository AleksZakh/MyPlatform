<script setup lang="ts">
import { RELEASE_NEWS } from '~~/shared/utils/space-release-news';
const props = defineProps<{ disabled?:boolean }>();
const emit = defineEmits<{ published: [] }>();
const {user,loggedIn}=useUserSession();
const busy=ref(false), confirmed=ref(false), error=ref(''), result=ref('');
let disposed=false;
watch(()=>user.value?.id,()=>{confirmed.value=false;error.value='';result.value='';});
onBeforeUnmount(()=>{disposed=true;});
async function publish(){
  if(busy.value||props.disabled||!confirmed.value||!loggedIn.value||!user.value?.id)return;
  const uid=user.value.id;
  busy.value=true;error.value='';result.value='';
  try{
    const response=await $fetch<{created:string[];skipped:string[]}>('/api/admin/news-releases',{method:'POST',headers:{'x-space-news':'1'},body:{confirm:true},retry:0});
    if(disposed||!loggedIn.value||uid!==user.value?.id)return;
    result.value=`Опубликовано: ${response.created.length}. Уже существуют: ${response.skipped.length}.`;
    confirmed.value=false;emit('published');
  }catch{if(!disposed&&uid===user.value?.id)error.value='Не удалось опубликовать обзор. Проверьте права и миграцию Space News.';}
  finally{busy.value=false;}
}
</script>
<template>
  <details class="sn-solid-panel sn-release-batch">
    <summary>Готовые новости о выпущенных обновлениях Space ({{ RELEASE_NEWS.length }})</summary>
    <p class="sn-help">Ознакомьтесь с текстами. Публикации появятся сразу после подтверждения, только для сотрудников (AD). Уже созданные записи не перезаписываются и не дублируются.</p>
    <div class="sn-release-batch-list">
      <article v-for="item in RELEASE_NEWS" :key="item.key">
        <h3>{{item.title}}</h3><p>{{item.summary}}</p><small v-if="item.isPinned" class="sn-pin"><Icon name="lucide:pin"/> Будет закреплено</small>
        <details><summary>Полный текст</summary><div class="sn-prose">{{item.body}}</div></details>
      </article>
    </div>
    <label class="sn-check"><input v-model="confirmed" type="checkbox" :disabled="busy||disabled"/> Подтверждаю, что эти обновления установлены и готовы к объявлению сотрудникам</label>
    <button type="button" class="sn-button sn-primary" :disabled="busy||disabled||!confirmed" @click="publish">{{busy?'Публикация…':'Опубликовать обзор обновлений'}}</button>
    <p v-if="result" class="sn-notice" role="status">{{result}}</p><p v-if="error" class="sn-error" role="alert">{{error}}</p>
  </details>
</template>
