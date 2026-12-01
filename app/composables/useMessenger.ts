import type { ChatChanges, ChatContacts, ChatDialog, ChatHistory, ChatInbox, ChatMessageDto, ChatPerson } from '~~/shared/types/chat';
import { useWebSocketStore } from '~/stores/websocket.store';
export function useMessenger() {
  const { loggedIn, user } = useUserSession();
  const presence = useWebSocketStore();
  const chatNotice = useChatNotification();
  const open = ref(false), search = ref(''), tab = ref<'dialogs' | 'contacts' | 'online'>('dialogs');
  const inbox = ref<ChatInbox>({ dialogs: [], unread: 0 }), contacts = ref<ChatPerson[]>([]);
  const invitee = ref<ChatPerson | null>(null), inviting = ref(false), invitationNotice = ref('');
  const contactsWarning = ref('');
  const contactsMore = ref(false), contactsLoading = ref(false);
  const active = ref<ChatDialog | null>(null), messages = ref<ChatMessageDto[]>([]);
  const error = ref(''), sending = ref(false), loading = ref(false), hasOlder = ref(false), draft = ref('');
  const pending = reactive(new Map<number, { clientId: string; body: string }>());
  const drafts = new Map<number, string>();
  const readTo = new Map<number, number>();
  const changeCursors = new Map<number, number>();
  let generation = 0, searching = 0, opening = 0, historyBusy = false, inboxBusy = false;
  let timer: ReturnType<typeof setInterval> | undefined, debounce: ReturnType<typeof setTimeout> | undefined;
  const headers = { 'x-space-chat': '1' };
  const myId = computed(() => user.value?.id || 0);
  function status(person: ChatPerson) { return presence.users.find(p => p.id === `${person.authType}:${person.id}`)?.status || 'offline'; }
  const people = computed<ChatPerson[]>(() => search.value.trim() || tab.value === 'contacts' ? contacts.value : presence.users.filter(p => Number(p.id.split(':')[1]) !== myId.value).map(p => ({ id: Number(p.id.split(':')[1]), authType: p.id.split(':')[0]!, fullName: p.name, login: p.login, status: 'ACTIVE' })).filter(p => Number.isSafeInteger(p.id)));
  function fail(e: any) { error.value = e?.data?.message || 'Не удалось выполнить запрос. Попробуйте ещё раз.'; }
  async function refreshInbox() {
    if (!loggedIn.value || inboxBusy) return;
    const g = generation; inboxBusy = true;
    try {
      const result = await $fetch<ChatInbox>('/api/chat/conversations');
      if (g !== generation) return;
      chatNotice.observe(result.dialogs, myId.value, open.value ? active.value?.id : undefined);
      inbox.value = result;
      if (active.value) {
        const found = result.dialogs.find(d => d.id === active.value?.id);
        if (found) active.value = found;
        else { const id = active.value.id; generation++; active.value = null; messages.value = []; draft.value = ''; drafts.delete(id); pending.delete(id); error.value = 'Доступ к диалогу закрыт.'; }
      }
    } catch (e) { if (g === generation && open.value) fail(e); }
    finally { inboxBusy = false; }
  }
  function merge(rows: ChatMessageDto[]) {
    const map = new Map(messages.value.map(m => [m.id, m]));
    for (const row of rows) {
      const prior = map.get(row.id);
      if (!prior || (row.revision || 0) >= (prior.revision || 0)) map.set(row.id, { ...prior, ...row });
    }
    messages.value = [...map.values()].sort((a,b) => a.id - b.id);
  }
  async function messageChanged(row: ChatMessageDto) {
    if (active.value?.id === row.conversationId) merge([row]);
    await refreshInbox();
  }
  async function select(dialog: ChatDialog) {
    invitee.value = null; invitationNotice.value = '';
    opening++;
    if (active.value) drafts.set(active.value.id, draft.value);
    changeCursors.delete(dialog.id);
    active.value = dialog; draft.value = drafts.get(dialog.id) || pending.get(dialog.id)?.body || '';
    messages.value = []; hasOlder.value = false; error.value = ''; loading.value = true;
    const g = ++generation;
    try {
      const result = await $fetch<ChatHistory>(`/api/chat/conversations/${dialog.id}/messages`);
      if (g !== generation) return;
      messages.value = result.messages; hasOlder.value = result.hasMore;
      active.value.peerReadThrough = result.peerReadThrough;
    } catch (e) { if (g === generation) fail(e); }
    finally { if (g === generation) loading.value = false; }
  }
  async function start(person: ChatPerson) {
    invitationNotice.value = ''; invitee.value = null;
    if (person.status === 'PENDING_ACTIVATION' && person.authType === 'DOMAIN') {
      opening++; generation++;
      if (active.value) drafts.set(active.value.id, draft.value);
      active.value = null; messages.value = []; loading.value = false; error.value = '';
      invitee.value = person;
      return;
    }
    const request = ++opening, owner = myId.value;
    error.value = '';
    try {
      const result = await $fetch<{ id: number }>('/api/chat/conversations', { method: 'POST', headers, body: { userId: person.id } });
      if (request !== opening || owner !== myId.value) return;
      await refreshInbox();
      if (request !== opening || owner !== myId.value) return;
      await select(inbox.value.dialogs.find(d => d.id === result.id) || { id: result.id, peer: person, unread: 0, last: null, readThrough: 0, peerReadThrough: 0 });
      tab.value = 'dialogs'; search.value = '';
    } catch (e) { fail(e); }
  }
  async function synchronize() {
    const id = active.value?.id, g = generation;
    if (!id || !open.value || historyBusy || loading.value) return;
    historyBusy = true;
    try {
      let more = true;
      while (more && g === generation) {
        const after = messages.value.at(-1)?.id || 0;
        const result = await $fetch<ChatHistory>(`/api/chat/conversations/${id}/messages`, { query: { after } });
        if (g !== generation) return;
        merge(result.messages); active.value!.peerReadThrough = result.peerReadThrough;
        more = result.hasMore && result.messages.length > 0;
      }
      // Refresh edits/deletions independently of the cursor for newly sent messages.
      let changedMore = true;
      while (changedMore && g === generation) {
        const result = await $fetch<ChatChanges>(`/api/chat/conversations/${id}/changes`, { query: { since: changeCursors.get(id) || 0 } });
        if (g !== generation) return;
        const loaded = new Set(messages.value.map(m => m.id));
        merge(result.messages.filter(m => loaded.has(m.id)));
        changeCursors.set(id, result.cursor);
        changedMore = result.hasMore && result.messages.length > 0;
      }
    } catch (e) { if (g === generation) fail(e); }
    finally { historyBusy = false; }
  }
  async function older() {
    if (!active.value || loading.value || !hasOlder.value) return;
    const g = ++generation, id = active.value.id; loading.value = true;
    changeCursors.delete(id);
    try {
      const result = await $fetch<ChatHistory>(`/api/chat/conversations/${id}/messages`, { query: { before: messages.value[0]?.id } });
      if (g === generation) { merge(result.messages); hasOlder.value = result.hasMore; }
    } catch (e) { if (g === generation) fail(e); }
    finally { if (g === generation) loading.value = false; }
  }
  async function send() {
    const id = active.value?.id;
    if (!id || active.value?.archived || sending.value || !draft.value.trim() || draft.value.trim().length > 4000) return;
    // Preserve clientId after an ambiguous network failure; retry cannot duplicate the message.
    const attempt = pending.get(id) || { clientId: crypto.randomUUID(), body: draft.value.trim() };
    pending.set(id, attempt); sending.value = true; error.value = '';
    try {
      const row = await $fetch<ChatMessageDto>(`/api/chat/conversations/${id}/messages`, { method: 'POST', headers, body: attempt });
      pending.delete(id); drafts.delete(id);
      if (active.value?.id === id) { draft.value = ''; await synchronize(); }
      await refreshInbox();
    } catch (e) { fail(e); }
    finally { sending.value = false; }
  }
  async function markVisibleRead() {
    if (!open.value || document.hidden || !document.hasFocus() || !active.value || loading.value) return;
    const id = active.value.id, through = messages.value.at(-1)?.id;
    if (!through || through <= Math.max(active.value.readThrough, readTo.get(id) || 0)) return;
    readTo.set(id, through);
    try {
      await $fetch(`/api/chat/conversations/${id}/read`, { method: 'POST', headers, body: { through } });
      await refreshInbox();
    } catch { readTo.delete(id); }
  }
  const retrying = computed(() => active.value ? pending.has(active.value.id) && !sending.value : false);
  function reset() { chatNotice.reset(); invitee.value = null; invitationNotice.value = ''; contactsMore.value = false; contactsLoading.value = false; generation++; searching++; opening++; open.value = false; active.value = null; inbox.value = { dialogs: [], unread: 0 }; messages.value = []; contacts.value = []; draft.value = ''; pending.clear(); drafts.clear(); readTo.clear(); changeCursors.clear(); }
  watch(() => loggedIn.value ? user.value?.id : null, () => { reset(); void refreshInbox(); });
  watch(open, value => { if (value) { void refreshInbox(); void synchronize(); void loadContacts(); } });
  async function loadContacts(more = false) {
    if (!loggedIn.value || !open.value || (more && contactsLoading.value)) return;
    const n = ++searching, value = search.value;
    contactsLoading.value = true;
    if (!more) { contacts.value = []; contactsMore.value = false; }
    try {
      const result = await $fetch<ChatContacts>('/api/chat/contacts', { query: { q: value, offset: more ? contacts.value.length : 0 } });
      if (n !== searching) return;
      contacts.value = more ? [...contacts.value, ...result.people] : result.people;
      contactsMore.value = result.hasMore; contactsWarning.value = result.warning || '';
    } catch (e) { if (n === searching) fail(e); }
    finally { if (n === searching) contactsLoading.value = false; }
  }
  async function invite() {
    const person = invitee.value, owner = myId.value;
    if (!person || inviting.value) return;
    inviting.value = true; error.value = ''; invitationNotice.value = '';
    try {
      await $fetch('/api/chat/invitations', { method: 'POST', headers, body: person.directoryLogin ? { directoryObjectId: person.directoryObjectId, directoryLogin: person.directoryLogin } : { userId: person.id } });
      if (owner !== myId.value) return;
      if (invitee.value === person) {
        invitee.value.invitationPending = true;
        invitationNotice.value = 'Приглашение отправлено. Переписка станет доступна после входа сотрудника в Space.';
      }
      await loadContacts();
    } catch (e) { if (owner === myId.value) fail(e); }
    finally { inviting.value = false; }
  }
  watch([search, tab], () => {
    clearTimeout(debounce); searching++; contactsLoading.value = false;
    contacts.value = []; contactsMore.value = false;
    debounce = setTimeout(() => { void loadContacts(); }, 250);
  });
  watch(() => [presence.chatRevision, presence.isConnected], () => { void refreshInbox(); void synchronize(); });
  function refreshVisible() { if (!document.hidden) { void refreshInbox(); void synchronize(); } }
  onMounted(() => { refreshVisible(); timer = setInterval(refreshVisible, 15000); document.addEventListener('visibilitychange', refreshVisible); window.addEventListener('focus', refreshVisible); });
  onBeforeUnmount(() => { generation++; clearInterval(timer); clearTimeout(debounce); document.removeEventListener('visibilitychange', refreshVisible); window.removeEventListener('focus', refreshVisible); });
  async function groupChanged(id: number) {
    while (inboxBusy && loggedIn.value) await new Promise(resolve => setTimeout(resolve, 25));
    if (!loggedIn.value) return;
    await refreshInbox();
    const dialog = inbox.value.dialogs.find(d => d.id === id);
    if (dialog && active.value?.id !== id) await select(dialog);
  }
  return { testSound: chatNotice.testSound, messageChanged, groupChanged, contactsWarning, invitee, inviting, invitationNotice, invite, contactsMore, contactsLoading, loadContacts, open, search, tab, inbox, active, messages, error, sending, loading, hasOlder, draft, myId, people, presence, retrying, status, select, start, older, send, markVisibleRead, refreshInbox };
}
