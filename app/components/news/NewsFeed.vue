<script setup lang="ts">
import { NEWS_CATEGORIES, newsDate, type NewsList, type NewsCategory } from '~~/shared/utils/space-news';
const props=withDefaults(defineProps<{full?:boolean}>(),{full:false});
const category=ref<NewsCategory|'ALL'>('ALL'), unreadOnly=ref(false), page=ref(1);
const data=ref<NewsList|null>(null), loading=ref(false), error=ref(''), reading=ref<number|null>(null);
const {user,loggedIn}=useUserSession();
const identity=()=>loggedIn.value?user.value?.id:null;
const pages=computed(()=>Math.max(1,Math.ceil((data.value?.total??0)/(data.value?.pageSize??(props.full?20:5)))));
let seq=0, controller:AbortController|undefined, timer:ReturnType<typeof setInterval>|undefined, disposed=false;
async function load(clear=false) {
  const token=++seq,id=identity(); controller?.abort();
  if(clear)data.value=null;
  error.value='';
  if(!id||disposed){loading.value=false;data.value=null;return;}
  const current=new AbortController();controller=current;loading.value=true;
  try {
    const result=await $fetch<NewsList>('/api/news',{query:{category:category.value,unread:unreadOnly.value?'1':'0',page:page.value,full:props.full?'1':'0'},signal:current.signal,retry:0});
    if(token===seq&&!disposed&&id===identity()){data.value=result;page.value=result.page;}
  }catch(e){if(token===seq&&!disposed&&!current.signal.aborted&&id===identity())error.value='Не удалось загрузить новости. Повторите попытку.';}
  finally{if(token===seq&&!disposed)loading.value=false;}
}
function filterChanged(){page.value=1;void load(true);}
function go(n:number){if(n<1||n>pages.value||loading.value)return;page.value=n;void load();}
async function markRead(postId:number){
  if(reading.value!==null)return;const id=identity();reading.value=postId;error.value='';
  try{await $fetch(`/api/news/${postId}/read`,{method:'POST',headers:{'x-space-news':'1'},retry:0});if(!disposed&&identity()===id)await load();}
  catch{if(!disposed&&identity()===id)error.value='Не удалось отметить новость прочитанной.';}
  finally{reading.value=null;}
}
function onVisible(){if(!document.hidden&&!loading.value)void load();}
onMounted(()=>{
  watch(identity,()=>{page.value=1;void load(true);},{immediate:true});
  timer=setInterval(()=>{if(!document.hidden&&!loading.value)void load();},60000);
  document.addEventListener('visibilitychange',onVisible);
});
onBeforeUnmount(()=>{disposed=true;controller?.abort();if(timer)clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);});
</script>
<template>
  <section class="space-news-feed" :aria-busy="loading">
    <header class="sn-feed-head">
      <!-- SPACE_ERGONOMICS_STAGE7_HOTFIX_NEWS_PANEL_V1 -->
      <span class="space-icon-tile"><Icon name="streamline-freehand-color:newspaper-fold" /></span>
      <div class="sn-grow"><h2>{{ full ? 'Все новости Space' : 'Новости Space' }}</h2><small v-if="data">Непрочитанных: {{ data.unread }}</small></div>
      <button type="button" class="sn-icon" title="Обновить новости" aria-label="Обновить новости" :disabled="loading" @click="load()"><Icon name="lucide:refresh-cw" /></button>
    </header>
    <div class="sn-filters">
      <label class="sn-field"><span>Категория</span><select v-model="category" @change="filterChanged"><option value="ALL">Все новости</option><option v-for="(label,key) in NEWS_CATEGORIES" :key="key" :value="key">{{ label }}</option></select></label>
      <label class="sn-check"><input v-model="unreadOnly" type="checkbox" @change="filterChanged" /> Только непрочитанные</label>
    </div>
    <p v-if="error" class="sn-error" role="alert">{{error}}</p>
    <div class="sn-news-list">
      <p v-if="loading&&!data" class="sn-empty" role="status">Загрузка новостей…</p>
      <p v-else-if="data&&!data.items.length" class="sn-empty">{{ unreadOnly ? 'Нет непрочитанных публикаций.' : 'Пока нет опубликованных новостей.' }}</p>
      <article v-for="item in data?.items || []" :key="item.id" class="sn-story" :class="{'sn-unread':!item.isRead}">
        <div class="sn-meta"><span>{{ NEWS_CATEGORIES[item.category] }}</span><time :datetime="item.publishAt">{{newsDate(item.publishAt)}}</time></div>
        <div v-if="item.isPinned" class="sn-pin"><Icon name="lucide:pin" /> Закреплено</div>
        <NuxtLink :to="`/news/${item.id}`" class="sn-story-title">{{item.title}}</NuxtLink>
        <p v-if="item.summary" class="sn-summary">{{item.summary}}</p>
        <div class="sn-story-foot"><NuxtLink :to="`/news/${item.id}`">Подробнее <Icon name="lucide:arrow-up-right" /></NuxtLink><button v-if="!item.isRead" type="button" class="sn-icon" title="Отметить прочитанной" aria-label="Отметить прочитанной" :disabled="reading!==null" @click="markRead(item.id)"><Icon name="lucide:check-check" /></button><small v-else>Прочитано</small></div>
      </article>
    </div>
    <footer class="sn-feed-footer">
      <div v-if="pages>1" class="sn-pagination"><button class="sn-button" :disabled="page<=1||loading" @click="go(page-1)">Назад</button><span>{{page}} / {{pages}}</span><button class="sn-button" :disabled="page>=pages||loading" @click="go(page+1)">Вперёд</button></div>
      <NuxtLink v-if="!full" to="/news" class="sn-all">Все новости <Icon name="lucide:arrow-right" /></NuxtLink>
    </footer>
  </section>
</template>
