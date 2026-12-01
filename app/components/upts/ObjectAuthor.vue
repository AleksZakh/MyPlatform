<script setup lang="ts">
import {computed} from 'vue';
import {workUserName,type WorkUser} from '~~/shared/types/work';
const props=defineProps<{author?:WorkUser|null;owner?:WorkUser|null}>();
const person=computed(()=>props.author||props.owner);
const label=computed(()=>props.author?'Автор объекта: '+workUserName(props.author):props.owner?'Владелец проекта: '+workUserName(props.owner)+' (автор объекта не записан)':'Автор объекта не записан');
const initials=computed(()=>person.value?workUserName(person.value).split(/\s+/).filter(Boolean).slice(0,2).map(s=>s[0]).join(''):'—');
</script>
<template><span class="object-author" :title="label" :aria-label="label">{{initials}}</span></template>
<style scoped>.object-author{border-radius:50%;width:23px;height:23px;flex:none;display:grid;place-items:center;background:var(--work-line);color:var(--work-text);font-size:9px;font-weight:500}</style>
