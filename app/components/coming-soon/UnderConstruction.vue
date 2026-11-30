<script setup lang="ts">
import { onMounted, ref } from 'vue';
import type { BoardSize } from '~/lib/coming-soon/pairs.mjs';
import PairGame from './PairGame.vue';

const route = useRoute();
let openedPath: string | undefined;
const auditUnavailable = ref(false);

async function recordEvent(kind: 'visit' | 'game_start', size?: BoardSize) {
  if (!openedPath) return;
  try {
    await $fetch('/api/coming-soon/events', {
      method: 'POST', headers: { 'x-space-work': '1' },
      body: kind === 'visit' ? { kind, path: openedPath } : { kind, path: openedPath, size },
      retry: 0, keepalive: true,
    });
  } catch {
    auditUnavailable.value = true;
    console.warn('[coming-soon] Не удалось зарегистрировать событие.');
  }
}

onMounted(() => {
  // Only on a real browser mount; no SSR or timer events.
  openedPath = route.path.replace(/\/+$/, '') || '/';
  void recordEvent('visit');
});
function recordGameStart(size: BoardSize) {
  void recordEvent('game_start', size);
}

const props = defineProps<{ section: string }>();
useHead({ title: () => `${props.section} — в разработке · Space` });
</script>

<template>
  <section class="space-coming-soon" aria-labelledby="coming-soon-title">
    <div class="cs-wrap">
      <div class="cs-topline">
        <div class="cs-breadcrumb">
          <NuxtLink to="/">Главная</NuxtLink>
          <UIcon name="i-lucide-chevron-right" aria-hidden="true" />
          <span>{{ section }}</span>
        </div>
        <span class="cs-product">Space <span> / </span> Разделы портала</span>
      </div>
      <div class="cs-grid">
        <article class="cs-hero">
          <div class="cs-pattern" aria-hidden="true"></div>
          <div class="cs-hero-content">
            <div class="cs-status"><span aria-hidden="true"></span> В разработке</div>
            <div class="cs-illustration" aria-hidden="true">
              <div class="cs-illustration-ring"></div>
              <div class="cs-window">
                <div class="cs-window-bar"><i></i><i></i><i></i></div>
                <UIcon name="i-lucide-hammer" class="cs-tool-icon" />
                <div class="cs-window-line"></div><div class="cs-window-line short"></div>
              </div>
              <div class="cs-gear"><UIcon name="i-lucide-settings" /></div>
            </div>
            <p class="cs-kicker">{{ section }}</p>
            <h1 id="coming-soon-title">Скоро <br/>здесь будет <br/><span>кое-что новое!</span></h1>
            <p class="cs-description">Мы работаем над этим разделом корпоративного портала. Он станет доступен после завершения разработки.</p>
            <div class="cs-separator"></div>
            <p class="cs-invite">А пока — небольшая разминка для памяти. Найдите все пары и попробуйте побить свой результат!</p>
            <NuxtLink to="/" class="cs-home"><UIcon name="i-lucide-arrow-left" aria-hidden="true" /> На главную</NuxtLink>
          </div>
          <div class="cs-hero-footer"><span>Space</span><span>Корпоративный портал</span></div>
        </article>
        <PairGame @start="recordGameStart" />
      </div>
      <p class="cs-note"><UIcon name="i-lucide-info" aria-hidden="true" /> Игра работает в браузере. Открытие раздела и запуск игры регистрируются в журнале событий Space. Ходы и результаты игры не сохраняются.</p>
      <p v-if="auditUnavailable" class="cs-note" role="status">Не удалось зарегистрировать одно из событий. Журнал временно недоступен.</p>
    </div>
  </section>
</template>

<style scoped>
.space-coming-soon {
  --cs-bg: #e5edf7; --cs-panel: #f9fbfd; --cs-raised: #e8eff6; --cs-field: #f1f5fa;
  --cs-line: #c3d0df; --cs-text: #172b40; --cs-muted: #52667d; --cs-accent: #235d96;
  --cs-icon: #d1deec; --cs-selection: #dceafb; --cs-button: #235d96; --cs-button-text: #fff;
  --cs-danger: #b42318; --cs-success: #237749; --cs-shadow: 0 9px 26px #213e5c15;
  min-height: 100%; width: 100%; box-sizing: border-box; background: var(--cs-bg); color: var(--cs-text);
  padding: clamp(18px, 3vw, 42px); display: flex; justify-content: center; align-items: flex-start;
}
:global(html.dark:not([data-space-contrast="high"]) .space-coming-soon) {
  --cs-bg: var(--space-bg, #263542); --cs-panel: var(--space-panel, #344757);
  --cs-raised: var(--space-raised, #3b4f60); --cs-field: var(--space-field, #20313f);
  --cs-line: var(--space-line, #506579); --cs-text: var(--space-text, #edf3f8);
  --cs-muted: var(--space-muted, #bac9d6); --cs-accent: #a5ccfb; --cs-icon: #26394c;
  --cs-selection: #284968; --cs-button: #8db8e9; --cs-button-text: #10253a;
  --cs-danger: #fca5a5; --cs-success: #86efac; --cs-shadow: 0 10px 30px #09131f55;
}
:global(html[data-space-contrast="high"] .space-coming-soon) {
  --cs-bg: #fff; --cs-panel: #fff; --cs-raised: #f1f5f9; --cs-field: #fff;
  --cs-line: #475569; --cs-text: #111827; --cs-muted: #334155; --cs-accent: #174b88;
  --cs-icon: #e2e8f0; --cs-selection: #dbeafe; --cs-button: #174b88; --cs-button-text: white; --cs-shadow: none;
}
.cs-wrap { width: 100%; max-width: 1320px; min-width: 0; }
.cs-topline, .cs-breadcrumb { display: flex; align-items: center; gap: 8px; }
.cs-topline { justify-content: space-between; margin-bottom: 18px; flex-wrap: wrap; color: var(--cs-muted); font-size: .8rem; }
.cs-breadcrumb a { color: var(--cs-accent); text-decoration: none; }
.cs-breadcrumb a:hover { text-decoration: underline; }
.cs-product { white-space: nowrap; }
.cs-product span { opacity: .55; margin-inline: 3px; }
.cs-grid { display: grid; grid-template-columns: minmax(0, .85fr) minmax(0, 1.15fr); align-items: start; gap: clamp(15px, 2vw, 28px); }
.cs-hero { position: relative; isolation: isolate; overflow: hidden; border: 1px solid #4a6175; border-radius: 18px; color: #f1f6fb; background: linear-gradient(145deg,#344c61 0%,#23394b 53%,#192b3d 100%); box-shadow: var(--cs-shadow); }
.cs-pattern { pointer-events: none; position: absolute; z-index: -1; inset: 0; background: radial-gradient(ellipse at 82% 13%, #80b0d42b, transparent 48%), repeating-linear-gradient(135deg, transparent 0px, transparent 35px, #c5e0fa0a 36px, #c5e0fa0a 37px); }
.cs-hero-content { padding: clamp(22px, 3.4vw, 43px); }
.cs-status { width: fit-content; display: flex; align-items: center; gap: 8px; border: 1px solid #78a6aa80; background: #9adfce15; border-radius: 99px; padding: 6px 12px; color: #b9eee1; font-size: .75rem; font-weight: 650; }
.cs-status > span { background: #73d7b8; width: 8px; height: 8px; border-radius: 50%; box-shadow: 0 0 0 4px #73d7b81c; }
.cs-illustration { position: relative; width: 186px; height: 130px; margin: 22px 0 16px; }
.cs-illustration-ring { position: absolute; width: 110px; height: 110px; border: 1px dashed #aac9de70; border-radius: 50%; right: 2px; top: 4px; }
.cs-window { position: absolute; left: 4px; top: 10px; width: 139px; height: 108px; border-radius: 10px; border: 1px solid #9fbace8c; background: #45647d; box-shadow: 0 14px 24px #08172560; transform: rotate(-7deg); text-align: center; }
.cs-window-bar { display: flex; padding: 8px 10px; gap: 4px; border-bottom: 1px solid #b5cfe54d; }
.cs-window-bar i { width: 5px; height: 5px; border-radius: 50%; background: #c2d7e8; }
.cs-tool-icon { color: #cae2f3; font-size: 29px; display: block; margin: 8px auto 5px; }
.cs-window-line { height: 3px; width: 59%; border-radius: 4px; background: #99b8ce; margin: 6px auto 0; }
.cs-window-line.short { width: 36%; opacity: .65; }
.cs-gear { position: absolute; display: grid; place-items: center; right: 0; bottom: 10px; width: 52px; height: 52px; border-radius: 13px; background: #a6ddd3; color: #214a51; box-shadow: 0 5px 20px #0715204d; transform: rotate(9deg); font-size: 30px; }
.cs-kicker { color: #c5d8ea; font-size: .78rem; letter-spacing: .065em; font-weight: 700; margin: 0 0 9px; text-transform: uppercase; overflow-wrap: anywhere; }
.cs-hero h1 { font-size: clamp(1.9rem, 3.1vw, 3rem); line-height: 1.08; letter-spacing: -.045em; font-weight: 800; margin: 0; }
.cs-hero h1 span { color: #a6ddd3; }
.cs-description, .cs-invite { max-width: 36ch; font-size: .95rem; line-height: 1.65; color: #d0deeb; margin: 18px 0 0; }
.cs-separator { height: 1px; background: #a7c0d14d; margin: 24px 0 18px; }
.cs-invite { margin: 0; color: #e6edf6; }
.cs-home { display: inline-flex; align-items: center; gap: 9px; color: #f4f9fd; border: 1px solid #9cbad48a; border-radius: 9px; padding: 10px 15px; font-size: .86rem; font-weight: 650; text-decoration: none; margin-top: 24px; background: #ffffff0b; }
.cs-home:hover { background: #ffffff19; }
.cs-hero-footer { border-top: 1px solid #a7c0d133; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 6px; color: #b7cbdc; font-size: .73rem; padding: 15px clamp(22px, 3.4vw, 43px); background: #0000000c; }
.cs-hero-footer span:first-child { font-weight: 750; color: #edf3f8; }
.cs-note { display: flex; gap: 7px; align-items: flex-start; color: var(--cs-muted); font-size: .77rem; margin: 18px 0 0; line-height: 1.55; }
.cs-note :deep(svg) { flex: 0 0 16px; margin-top: 2px; }
:global(html[data-space-contrast="high"] .space-coming-soon .cs-hero) { background: #172b40; box-shadow: none; border: 2px solid #111827; }
@media (max-width: 1080px) { .cs-grid { grid-template-columns: minmax(0, 1fr); max-width: 760px; margin: 0 auto; } .cs-hero h1 br { display: none; } .cs-hero h1 { line-height: 1.15; } .cs-hero-content { padding: 25px; } .cs-illustration { display: none; } .cs-kicker { margin-top: 20px; } }
@media (max-width: 560px) { .space-coming-soon { padding: 12px; } .cs-product { display: none; } .cs-hero-content { padding: 18px; } }
</style>
