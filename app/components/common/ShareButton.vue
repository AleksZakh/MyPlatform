<script setup lang="ts">
import { parseShareTarget, SHARE_LABELS, type ShareKind } from '~~/shared/utils/chat-share';
const props = defineProps<{ kind: ShareKind; id: string|number; iconOnly?: boolean }>();
type Person = { id: number; name: string; department: string; hasEmail: boolean };
const target = computed(() => parseShareTarget(props.kind, String(props.id)));
const trigger=ref<HTMLButtonElement|null>(null);
let pointerClose=false;
function afterClose(){if(pointerClose&&document.activeElement===trigger.value)trigger.value?.blur();pointerClose=false;}
const dialog = ref<HTMLDialogElement|null>(null), search = ref(''), people = ref<Person[]>([]), chosen = ref<Person|null>(null), comment = ref(''), email = ref(false), busy = ref(false), searching = ref(false), more = ref(false), error = ref(''), result = ref('');
let timer: ReturnType<typeof setTimeout>|undefined, seq = 0, key = '';
const frozen = ref(false),checking=ref(false),recipientAllowed=ref(false);let accessSeq=0;
watch([chosen,target],async()=>{const n=++accessSeq;recipientAllowed.value=false;error.value='';if(!chosen.value||!target.value)return;checking.value=true;try{await $fetch('/api/chat/share-access',{query:{...target.value,recipientId:String(chosen.value.id)}});if(n===accessSeq)recipientAllowed.value=true;}catch(e:any){if(n===accessSeq)error.value=e?.data?.message||'Не удалось проверить права получателя.';}finally{if(n===accessSeq)checking.value=false;}});
async function load() {
  const n = ++seq; searching.value = true;
  try { const r = await $fetch<{ people: Person[]; more: boolean }>('/api/chat/share-recipients', { query: { q: search.value } }); if (n === seq) { people.value = r.people; more.value = r.more; } }
  catch { if(n === seq) error.value = 'Не удалось загрузить сотрудников.'; }
  finally { if(n === seq) searching.value = false; }
}
watch(search, () => { clearTimeout(timer); seq++; if (dialog.value?.open) timer = setTimeout(load, 250); });
function show() {
  if (!target.value || !dialog.value || busy.value) return;
  chosen.value = null; comment.value = ''; email.value = false; error.value = ''; result.value = ''; search.value = ''; people.value = []; frozen.value = false; key = crypto.randomUUID();
  dialog.value.showModal(); void load();
}
function choose(p: Person) { if (frozen.value) return; chosen.value = {...p}; if (!p.hasEmail) email.value = false; }
function close(event?:Event) { if (!busy.value) { pointerClose=!!event&&'detail' in event&&Number(event.detail)>0;dialog.value?.close();queueMicrotask(afterClose);seq++;clearTimeout(timer); } }
const mailLabel: Record<string,string> = { SENT: 'Почтовый сервер принял копию.', FAILED: 'Копию на почту отправить не удалось.', LIMIT: 'Достигнут лимит почтовых копий.', UNKNOWN: 'Результат отправки почты неизвестен; повтор автоматически не выполняется.' };
async function send() {
  const t = target.value, p = chosen.value; if(!t || !p || busy.value || result.value || !recipientAllowed.value || checking.value) return;
  busy.value = true; error.value = ''; frozen.value = true;
  try {
    const r = await $fetch<{ emailStatus: string }>('/api/chat/share', { method: 'POST', headers: { 'x-space-chat': '1' }, body: { ...t, recipientId: p.id, clientId: key, comment: comment.value, emailCopy: email.value }, retry: 0 });
    result.value = 'Сообщение отправлено. ' + (email.value ? (mailLabel[r.emailStatus] || 'Проверьте почту.') : '');
  } catch(e: any) { error.value = e?.data?.message || 'Ответ не получен. Можно повторить тот же запрос без создания второго сообщения.'; if(e?.statusCode===403||e?.data?.statusCode===403){frozen.value=false;recipientAllowed.value=false;} }
  finally { busy.value = false; }
}
onBeforeUnmount(() => { clearTimeout(timer); seq++; accessSeq++; });
</script>
<template>
 <span v-if="target" class="space-share-host" @click.stop @dblclick.stop @pointerdown.stop @keydown.stop>
  <button ref="trigger" type="button" class="space-share-trigger" title="Поделиться" aria-label="Поделиться" @click="show">
   <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none"><path d="M3 18c1-7 5-10 12-10V4l7 7-7 7v-4C9 14 6 15 3 18Z" fill="currentColor" opacity=".2"/><path d="M3 18c1-7 5-10 12-10V4l7 7-7 7v-4C9 14 6 15 3 18Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>
  </button>
  <dialog ref="dialog" class="space-share-dialog" aria-label="Поделиться в Space" @cancel.prevent="close">
   <header class="space-share-head"><strong>Поделиться</strong><button type="button" aria-label="Закрыть" :disabled="busy" @click="close">×</button></header>
   <section class="space-share-body">
    <p>{{ SHARE_LABELS[target.kind] }} · #{{ target.id }}</p>
    <p class="space-share-muted">Ссылка не предоставляет новых прав доступа к объекту.</p>
    <p v-if="kind==='chat-attachment'" class="space-share-muted">Получатель должен иметь доступ к исходной переписке.</p>
    <label>Получатель<input v-model="search" type="search" placeholder="ФИО, логин или почта" :disabled="frozen" /></label>
    <div v-if="!frozen" class="space-share-people" role="list" :aria-busy="searching">
     <button v-for="person in people" :key="person.id" type="button" :aria-pressed="chosen?.id===person.id" @click="choose(person)"><strong>{{ person.name }}</strong><small>{{ person.department }}</small></button>
     <small v-if="searching">Поиск…</small><small v-else-if="!people.length">Сотрудники не найдены.</small><small v-if="more">Уточните поиск для других сотрудников.</small>
    </div>
    <p v-if="chosen"><strong>Кому:</strong> {{ chosen.name }}</p><p v-if="checking" role="status">Проверяем права получателя…</p><p v-else-if="recipientAllowed" class="space-share-muted">У получателя есть доступ к ресурсу.</p>
    <label>Комментарий<textarea v-model="comment" rows="2" maxlength="1000" :disabled="frozen" /></label>
    <label class="space-share-check"><input v-model="email" type="checkbox" :disabled="frozen || !chosen?.hasEmail" /> Отправить копию на почту</label>
    <small v-if="chosen && !chosen.hasEmail">В профиле получателя нет почтового адреса.</small>
    <p v-if="error" role="alert" class="space-share-error">{{ error }}</p><p v-if="result" role="status">{{ result }}</p>
   </section>
   <footer class="space-share-head"><UButton type="button" :loading="busy" :disabled="!chosen || busy || !!result || checking || !recipientAllowed" @click="send">{{ frozen?'Повторить':'Отправить' }}</UButton><UButton type="button" variant="outline" color="neutral" :disabled="busy" @click="close">Закрыть</UButton></footer>
  </dialog>
 </span>
</template>
<style scoped>
.space-share-host{display:inline-flex;vertical-align:middle;min-width:0;flex-shrink:0}.space-share-trigger{display:inline-flex;align-items:center;justify-content:center;gap:4px;cursor:pointer;color:var(--work-accent,#28689c);white-space:nowrap;min-width:24px;min-height:24px}.space-share-host>.space-share-trigger{width:24px;height:24px;min-height:24px;padding:3px!important;border:0!important;background:transparent!important;box-shadow:none!important;border-radius:4px;opacity:.7}.space-share-host>.space-share-trigger:hover{opacity:1}.space-share-host>.space-share-trigger:focus-visible{outline:2px solid currentColor;outline-offset:2px;opacity:1}.space-share-trigger svg{flex:none}
@media(hover:hover) and (pointer:fine){:global(tr:not(:hover) .space-share-trigger:not(:focus-visible)),:global([role=row]:not(:hover) .space-share-trigger:not(:focus-visible)){opacity:0;pointer-events:none}}
.space-share-dialog{position:fixed;inset:0;margin:auto;max-width:calc(100vw - 24px);width:440px;max-height:calc(100dvh - 32px);padding:0;border:1px solid #b7c6d5;border-radius:7px;background:#fff;color:#213345;box-shadow:0 6px 35px #182d4c55;text-align:left;white-space:normal;overflow:auto;z-index:10000;font:inherit;line-height:1.45}.space-share-dialog::backdrop{background:#182b3d66}.space-share-dialog:not([open]){display:none}.space-share-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 16px;background:#e8e8ea;border-bottom:1px solid #b7c6d5}.space-share-body{padding:14px 16px;display:grid;gap:10px}.space-share-body label{display:grid;gap:4px;font-size:13px}.space-share-body input:not([type=checkbox]),.space-share-body textarea{width:100%;box-sizing:border-box;border:1px solid #a5b6c7;border-radius:5px;padding:6px 8px;background:transparent;color:inherit}.space-share-body .space-share-check{display:flex;align-items:center;gap:7px}.space-share-people{max-height:155px;overflow:auto;display:grid;gap:3px}.space-share-people button{display:grid;text-align:left;padding:6px 8px;border:1px solid #abbfd0;border-radius:4px;font-size:13px;color:inherit;background:transparent}.space-share-people button[aria-pressed=true]{background:#dcecfb}.space-share-muted,.space-share-body small{font-size:12px;opacity:.8}.space-share-error{color:#b91c1c}.space-share-dialog footer{justify-content:flex-end;border-bottom:0;border-top:1px solid #b7c6d5}:global(html.dark .space-share-dialog){background:#293b4a;color:#f1f5f9;border-color:#61778b}:global(html.dark .space-share-head){background:#465765;border-color:#61778b}:global(html.dark .space-share-people button[aria-pressed=true]){background:#284968}:global(html.dark .space-share-trigger){color:#93c5fd}:global(html.dark .space-share-error){color:#fca5a5}
</style>
