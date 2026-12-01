<script setup lang="ts">
import type { ChatMessageDto } from '~~/shared/types/chat';
import { CHAT_MAX_FILE_BYTES, safeChatFilename } from '~~/shared/utils/chat-share';
const props = defineProps<{ conversationId: number; disabled?: boolean; direct?: boolean }>();
const emit = defineEmits<{ sent: [message: ChatMessageDto] }>();
const picker = ref<HTMLInputElement|null>(null), file = shallowRef<File|null>(null), busy = ref(false), error = ref('');
const emailCopy = ref(false), notice = ref(''), attempted = ref(false);
let key = '', controller: AbortController|undefined;
function clear() { file.value = null; emailCopy.value = false; attempted.value = false; key = ''; error.value = ''; if (picker.value) picker.value.value = ''; }
function choose(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]; clear(); notice.value = '';
  // The input must be reset only after retaining the selected File.
  if (!f) return;
  if (!safeChatFilename(f.name) || f.size < 1 || f.size > CHAT_MAX_FILE_BYTES) { error.value = 'Выберите файл размером от 1 байта до 25 МиБ с допустимым именем.'; return; }
  file.value = f; key = crypto.randomUUID();
}
async function upload() {
  const f = file.value; if (!f || busy.value || props.disabled) return;
  busy.value = true; attempted.value = true; notice.value = ''; error.value = ''; controller = new AbortController();
  try {
    const message = await $fetch<ChatMessageDto & {emailStatus:string}>(`/api/chat/conversations/${props.conversationId}/attachment`, { method: 'POST', body: f, headers: { 'content-type': 'application/octet-stream', 'x-space-chat': '1', 'x-file-key': key, 'x-file-name': encodeURIComponent(f.name), 'x-file-size': String(f.size), 'x-file-email-copy': props.direct && emailCopy.value ? '1' : '0' }, signal: controller.signal, retry: 0 });
    const copy = emailCopy.value; clear(); emit('sent', message);
    if(copy) notice.value = message.emailStatus==='SENT'?'Почтовая копия принята SMTP.':'Файл отправлен в чат; почтовая копия не подтверждена.';
  } catch (e: any) { error.value = e?.data?.message || 'Не удалось загрузить файл. Повторите отправку.'; }
  finally { busy.value = false; controller = undefined; }
}
onBeforeUnmount(() => controller?.abort());
</script>
<template>
 <div class="space-chat-attachment flex flex-wrap items-center gap-2 text-sm">
  <input ref="picker" type="file" hidden aria-label="Выбрать вложение" :disabled="disabled || busy" @change="choose" />
  <UButton type="button" size="xs" color="neutral" variant="outline" icon="lucide:paperclip" :disabled="disabled || busy || attempted" @click="picker?.click()">Прикрепить файл</UButton>
  <template v-if="file"><span class="min-w-0 break-all">{{ file.name }} ({{ (file.size/1024/1024).toFixed(2) }} МиБ)</span><UButton type="button" size="xs" :loading="busy" :disabled="disabled || busy" @click="upload">Отправить файл</UButton><UButton type="button" size="xs" color="neutral" variant="ghost" :disabled="busy" @click="clear">Отмена</UButton></template>
  <label v-if="file&&direct" class="basis-full flex items-center gap-2 text-xs"><input type="checkbox" v-model="emailCopy" :disabled="busy||attempted"/> Отправить копию ссылки на почту</label>
  <p v-if="notice" class="basis-full text-xs" role="status">{{ notice }}</p>
  <p v-if="error" class="basis-full text-red-600 dark:text-red-300" role="alert">{{ error }}</p>
 </div>
</template>
