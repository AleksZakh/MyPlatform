import type { ChatDialog } from '~~/shared/types/chat';
export function useChatNotification() {
  const { preferences } = useUserPreferences();
  const toast = useToast();
  const seen = new Map<number, number>();
  let initialized = false;
  let audio: AudioContext | undefined;
  let lastPlayed = 0;
  let disposed = false;
  let pendingResume: Promise<boolean> | undefined;
  async function unlock(force = false, event?: Event) {
    if (disposed || !event?.isTrusted || (!force && !preferences.value.notifications.chatSound)) return false;
    if (audio?.state === 'running') return true;
    // Synthetic events and non-activating keys/touch-down must not unlock audio.
    if (navigator.userActivation && !navigator.userActivation.isActive) return false;
    if (pendingResume) return pendingResume;
    try {
      audio ||= new AudioContext();
      const context = audio;
      if (context.state === 'running') return true;
      pendingResume = context.resume().then(() => !disposed && context.state === 'running', () => false);
      return await pendingResume;
    } catch { return false; }
    finally { pendingResume = undefined; }
  }
  const gesture = (event: Event) => {
    if (!event.isTrusted) return;
    if (event instanceof KeyboardEvent && (event.repeat || event.isComposing || event.key === 'Escape' || event.ctrlKey || event.altKey || event.metaKey || ['Shift', 'Control', 'Alt', 'Meta', 'Tab'].includes(event.key))) return;
    void unlock(false, event);
  };
  onMounted(() => { window.addEventListener('click', gesture, true); window.addEventListener('keydown', gesture, true); });
  onUnmounted(() => {
    disposed = true;
    window.removeEventListener('click', gesture, true); window.removeEventListener('keydown', gesture, true);
    if (audio && audio.state !== 'closed') void audio.close().catch(() => {});
  });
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
  async function testSound(event?: Event) { lastPlayed = 0; if (!(await unlock(true, event)) || !play()) toast.add({ title: 'Браузер не разрешил воспроизведение звука.', color: 'warning' }); }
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
