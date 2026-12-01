<script setup lang="ts">
import FilePreview from '~/components/common/FilePreview.vue';
import { parseShareTarget, SHARE_LABELS } from '~~/shared/utils/chat-share';
const route = useRoute();
const target = computed(() => parseShareTarget(route.query.kind, route.query.id));
const error = ref(''), busy = ref(false),file=ref<{name:string;url:string}|null>(null);
async function open() {
  const t = target.value;
  if (!t || busy.value) { if (!t) error.value = 'Некорректная ссылка Space.'; return; }
  busy.value = true; error.value = '';
  try {
    const { destination,file:preview } = await $fetch<{ destination: string;file?:{name:string;url:string} }>('/api/chat/share-target', { query: t });
    if (!destination.startsWith('/') || destination.startsWith('//') || destination.includes('\\')) throw new Error('Invalid destination');
    if(preview)file.value=preview;
    else if (destination.startsWith('/api/')) window.location.assign(destination);
    else await navigateTo(destination, { replace: true });
  } catch (e: any) { error.value = e?.data?.message || 'Не удалось открыть ссылку. Объект мог быть удалён, либо у вас нет доступа.'; }
  finally { busy.value = false; }
}
onMounted(open);
useHead({ title: 'Общая ссылка — Space' });
</script>
<template>
  <section class="p-8 max-w-2xl space-y-4">
    <h1 class="text-xl font-semibold">{{ target ? SHARE_LABELS[target.kind] : 'Общая ссылка' }}</h1>
    <p v-if="error" role="alert" class="text-red-600 dark:text-red-300">{{ error }}</p>
    <p v-else role="status">{{ busy ? 'Проверяем доступ…' : 'Если файл не открылся автоматически, нажмите «Открыть».' }}</p>
    <div class="flex gap-2"><UButton :loading="busy" :disabled="!target" @click="open">Открыть</UButton><UButton to="/" variant="outline" color="neutral">На главную</UButton></div>
  </section><FilePreview v-if="file" :name="file.name" :url="file.url" @close="file=null" />
</template>
