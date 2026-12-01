<script setup lang="ts">
import {ref,computed,onMounted,onBeforeUnmount,defineAsyncComponent} from 'vue';
import {previewKind,previewUrl} from '~~/shared/utils/file-preview';
const props=defineProps<{name:string;url:string}>();const emit=defineEmits<{close:[]}>();
const Pdf=defineAsyncComponent(()=>import('vue-pdf-embed'));
const dialog=ref<HTMLDialogElement|null>(null),error=ref(''),page=ref(1),pages=ref(0),loading=ref(true);
const kind=computed(()=>previewKind(props.name));const source=computed(()=>previewUrl(props.url));
function failed(){loading.value=false;error.value='Не удалось открыть предпросмотр. Файл может быть недоступен, превышать лимит (PDF/изображения — 100 МБ, Office — 25 МБ), либо серверу не удалось выполнить преобразование.';}
onMounted(()=>dialog.value?.showModal());onBeforeUnmount(()=>dialog.value?.close());
</script>
<template><dialog ref="dialog" class="space-file-preview" aria-label="Просмотр файла" @cancel.prevent="emit('close')">
 <header><div><strong>{{name}}</strong><small>Просмотр файла</small></div><button type="button" aria-label="Закрыть просмотр" @click="emit('close')">×</button></header>
 <section><p v-if="error" role="alert">{{error}}</p><p v-if="kind==='unsupported'">Предпросмотр этого формата не поддерживается. Можно скачать оригинал.</p>
 <template v-else-if="!error"><p v-if="loading" role="status">Подготавливаем просмотр…</p><img v-if="kind==='image'" :src="source" :alt="name" @load="loading=false" @error="failed"/><Pdf v-else :source="source" :page="page" @loaded="pages=$event.numPages;loading=false" @loading-failed="failed" @rendering-failed="failed"/></template>
 </section><footer><template v-if="kind==='pdf'&&pages&&!error"><button type="button" :disabled="page<=1" @click="page--">Назад</button><span>{{page}} / {{pages}}</span><button type="button" :disabled="page>=pages" @click="page++">Далее</button></template><a :href="url" download>Скачать оригинал</a><button type="button" @click="emit('close')">Закрыть</button></footer>
</dialog></template>
<style scoped>
.space-file-preview{position:fixed;inset:0;width:min(1180px,calc(100vw - 32px));height:min(900px,calc(100dvh - 32px));max-height:calc(100dvh - 32px);max-width:calc(100vw - 32px);margin:auto;padding:0;border:1px solid var(--work-line,#cad5e5);border-radius:8px;background:var(--work-panel,#fff);color:var(--work-text,#213345);box-shadow:0 8px 35px #182d4c55;z-index:10020;overflow:hidden}.space-file-preview[open]{display:flex;flex-direction:column}.space-file-preview::backdrop{background:#182b3d66}.space-file-preview header,.space-file-preview footer{display:flex;align-items:center;gap:12px;padding:12px 18px;background:var(--space-modal-header-bg,#e8e8ea);flex:none}.space-file-preview header>div{flex:1;min-width:0;overflow-wrap:anywhere}.space-file-preview small{display:block;opacity:.7}.space-file-preview section{flex:1;min-height:0;overflow:auto;padding:16px}.space-file-preview img{display:block;max-width:100%;max-height:100%;object-fit:contain;margin:auto}.space-file-preview footer{justify-content:flex-end;flex-wrap:wrap}.space-file-preview button,.space-file-preview a{border:1px solid var(--work-line,#cad5e5);border-radius:4px;padding:5px 9px;color:inherit;background:transparent}.space-file-preview button:disabled{opacity:.4}:global(html.dark .space-file-preview){background:#293b4a;color:#f1f5f9}:global(html.dark .space-file-preview header),:global(html.dark .space-file-preview footer){background:#465765}
</style>
