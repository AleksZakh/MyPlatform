<script setup lang="ts">
import NewsFeed from './NewsFeed.vue';
const {preferences}=useUserPreferences();
const {user}=useUserSession();
const visible=computed(()=>preferences.value.display.showHomeNews!==false);
const collapsed=ref(false);
watch(()=>user.value?.id,()=>{collapsed.value=false;});
</script>
<template>
  <div class="space-news-home-grid" :class="{'sn-home-hidden':!visible,'sn-home-collapsed':visible&&collapsed}">
    <div class="sn-home-main"><slot /></div>
    <aside v-if="visible" class="sn-home-aside space-glass-surface space-glass-blur" aria-label="Новости Space">
      <div class="sn-collapse-bar"><button type="button" class="sn-icon" :title="collapsed?'Развернуть новости':'Свернуть новости'" :aria-label="collapsed?'Развернуть новости':'Свернуть новости'" :aria-expanded="!collapsed" @click="collapsed=!collapsed"><Icon :name="collapsed?'lucide:panel-right-open':'lucide:panel-right-close'" /></button></div>
      <NewsFeed v-if="!collapsed" />
      <NuxtLink v-else to="/news" class="sn-icon sn-collapsed-link" title="Все новости" aria-label="Все новости"><Icon name="lucide:newspaper" /></NuxtLink>
    </aside>
    <NuxtLink v-else to="/news" class="sn-hidden-link sn-button" title="Открыть новости"><Icon name="lucide:newspaper" /> Новости</NuxtLink>
  </div>
</template>
