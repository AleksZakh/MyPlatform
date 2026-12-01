import type { ChatDialog } from '~~/shared/types/chat';
export function useChatNotification() {
  const { preferences } = useUserPreferences();
  const toast = useToast();
  const seen = new Map<number, number>();
  let initialized = false;
  let audio: AudioContext | undefined;
  let lastPlayed = 0;
  async function unlock(force = false) {
    if (!force && !preferences.value.notifications.chatSound) return false;
    try { audio ||= new AudioContext(); await audio.resume(); return audio.state === 'running'; }
    catch { return false; }
  }
  const gesture = () => { void unlock(); };
  onMounted(() => { window.addEventListener('pointerdown', gesture); window.addEventListener('keydown', gesture); });
  onUnmounted(() => { window.removeEventListener('pointerdown', gesture); window.removeEventListener('keydown', gesture); void audio?.close().catch(() => {}); });
  function play() {
    if (!audio || audio.state !== 'running') return false;
    const context = audio;
    if (Date.now() - lastPlayed < 350) return true;
    lastPlayed = Date.now();
    for (const [index, frequency] of [660, 880].entries()) {
      const start = context.currentTime + index * .14, end = start + .20;
      const oscillator = context.createOscillator(), gain = context.createGain();
      oscillator.type = 'sine'; oscillator.frequency.value = frequency;
      oscillator.connect(gain); gain.connect(context.destination);
      gain.gain.setValueAtTime(.001, start); gain.gain.exponentialRampToValueAtTime(.07, start + .012); gain.gain.exponentialRampToValueAtTime(.001, end);
      oscillator.start(start); oscillator.stop(end); oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    }
    return true;
  }
  async function testSound() { lastPlayed = 0; if (!(await unlock(true)) || !play()) toast.add({ title: 'Браузер не разрешил воспроизведение звука.', color: 'warning' }); }
  function observe(dialogs: ChatDialog[], myId: number, activeId?: number) {
    const incoming = dialogs.filter(d => d.last && !d.last.deletedAt && d.last.id > (seen.get(d.id) || 0) && d.last.senderId !== myId && (d.unread > 0 || d.id === activeId));
    for (const d of dialogs) if (d.last) seen.set(d.id, Math.max(seen.get(d.id) || 0, d.last.id));
    if (!initialized) { initialized = true; return; }
    if (!incoming.length) return;
    const settings = preferences.value.notifications;
    const popup = incoming.filter(d => !(d.id === activeId && !document.hidden && document.hasFocus()));
    if (settings.chatPopup && popup.length) toast.add({ id: 'space-chat-incoming', title: popup.length === 1 ? 'Новое сообщение' : 'Новые сообщения', description: 'Откройте «Сообщения», чтобы прочитать.', color: 'info' });
    if (settings.chatSound) play();
  }
  return { observe, testSound, reset: () => { initialized = false; seen.clear(); } };
}
