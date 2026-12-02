<script setup lang="ts">
import {NEWS_CATEGORIES,newsDate,positiveNewsId,type NewsDetail} from '~~/shared/utils/space-news';
useSeoMeta({title:'Space — публикация'});
const route=useRoute();const {user,loggedIn}=useUserSession();
const id=computed(()=>positiveNewsId(route.params.id));
const detail=ref<NewsDetail|null>(null),loading=ref(true),error=ref(''),saving=ref(false);
let seq=0,controller:AbortController|undefined,disposed=false;
async function load(){
  const token=++seq,uid=user.value?.id,postId=id.value;controller?.abort();detail.value=null;error.value='';loading.value=true;
  if(!postId||!loggedIn.value||!uid){loading.value=false;error.value='Публикация недоступна.';return;}
  const current=new AbortController();controller=current;
  try{const result=await $fetch<NewsDetail>(`/api/news/${postId}`,{signal:current.signal,retry:0});if(token===seq&&!disposed&&uid===user.value?.id)detail.value=result;}
  catch(e:any){if(token===seq&&!disposed&&!current.signal.aborted)error.value=e?.statusCode===404||e?.statusCode===403?'Публикация недоступна.':'Не удалось загрузить публикацию.';}
  finally{if(token===seq&&!disposed)loading.value=false;}
}
async function mark(){
  const post=detail.value,uid=user.value?.id;if(!post||saving.value||post.isRead)return;saving.value=true;error.value='';
  try{await $fetch(`/api/news/${post.id}/read`,{method:'POST',headers:{'x-space-news':'1'},retry:0});if(!disposed&&uid===user.value?.id&&detail.value?.id===post.id)detail.value={...detail.value,isRead:true};}
  catch{if(!disposed)error.value='Не удалось отметить новость прочитанной.';}finally{saving.value=false;}
}
onMounted(()=>{watch([id,()=>loggedIn.value?user.value?.id:null],load,{immediate:true});});
onBeforeUnmount(()=>{disposed=true;controller?.abort();});
</script>
<template>
  <section class="sn-page"><div class="sn-page-top"><NuxtLink to="/news" class="sn-button"><Icon name="lucide:arrow-left" /> Все новости</NuxtLink><NuxtLink to="/" class="sn-button">Главная</NuxtLink></div>
    <div class="sn-solid-panel sn-article"><p v-if="loading" role="status">Загрузка…</p><p v-if="error" class="sn-error" role="alert">{{error}}</p>
      <article v-if="detail"><div class="sn-meta"><span>{{NEWS_CATEGORIES[detail.category]}}</span><time :datetime="detail.publishAt">{{newsDate(detail.publishAt,true)}} (МСК)</time></div><h1>{{detail.title}}</h1><p v-if="detail.summary" class="sn-article-summary">{{detail.summary}}</p><div class="sn-prose">{{detail.body}}</div><div class="sn-page-top"><button v-if="!detail.isRead" class="sn-button sn-primary" :disabled="saving" @click="mark"><Icon name="lucide:check-check" /> Отметить прочитанной</button><span v-else>Прочитано</span></div></article>
      <button v-else-if="!loading" class="sn-button" @click="load">Повторить</button>
    </div>
  </section>
</template>
