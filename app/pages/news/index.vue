<script setup lang="ts">
import NewsFeed from '~/components/news/NewsFeed.vue';
useSeoMeta({title:'Space — новости'});
</script>
<template><section class="sn-page"><div class="sn-page-top"><NuxtLink to="/" class="sn-button"><Icon name="lucide:arrow-left" /> На главную</NuxtLink></div><div class="sn-solid-panel sn-archive"><NewsFeed full /></div></section></template>
