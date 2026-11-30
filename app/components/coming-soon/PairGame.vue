<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';
import {
  BOARD_SIZES, advanceRound, cardName, flipCard, formatTime,
  newRound, remainingSeconds, secondsForSize,
  type BoardSize, type PairRound,
} from '~/lib/coming-soon/pairs.mjs';

const emit = defineEmits<{ start: [size: BoardSize] }>();
const size = ref<BoardSize>(4);
const round = shallowRef<PairRound | null>(null);
const clock = ref(0);
let timer: ReturnType<typeof setInterval> | undefined;
const difficultyNames: Record<BoardSize, string> = {
  2: 'Разминка', 4: 'Лёгкий', 6: 'Средний', 8: 'Сложный', 10: 'Эксперт',
};
const playing = computed(() => round.value?.status === 'playing');
const totalPairs = computed(() => (round.value?.size ?? size.value) ** 2 / 2);
const foundPairs = computed(() => (round.value?.matched.length ?? 0) / 2);
const timeLeft = computed(() => round.value ? remainingSeconds(round.value, clock.value) : secondsForSize(size.value));
const timeLimit = computed(() => secondsForSize(round.value?.size ?? size.value));
const progress = computed(() => timeLeft.value / timeLimit.value * 100);
const resultText = computed(() => round.value?.status === 'won'
  ? 'Отлично! Все пары найдены.'
  : round.value?.status === 'lost'
    ? 'Время вышло. Попробуйте ещё раз!'
    : '');
const boardStyle = computed(() => ({
  '--pair-size': String(round.value?.size ?? size.value),
  '--pair-board-width': `${Math.min(600, (round.value?.size ?? size.value) * 76)}px`,
}));
const assetRoot = '/games/pairs/cards/';

function stopClock() {
  if (timer !== undefined) clearInterval(timer);
  timer = undefined;
}
function tick() {
  if (!round.value) return;
  const now = Date.now();
  clock.value = now;
  round.value = advanceRound(round.value, now);
  if (round.value.status !== 'playing') stopClock();
}
function start() {
  stopClock();
  clock.value = Date.now();
  round.value = newRound(size.value, clock.value);
  timer = setInterval(tick, 150);
  emit('start', round.value.size);
}
function selectSize(value: BoardSize) {
  if (value === size.value) return;
  size.value = value;
  round.value = null;
  stopClock();
}
function flip(index: number) {
  if (!round.value) return;
  clock.value = Date.now();
  round.value = flipCard(round.value, index, clock.value);
  if (round.value.status !== 'playing') stopClock();
}
function visible(index: number) {
  return !!round.value && (round.value.open.includes(index) || round.value.matched.includes(index));
}
function matched(index: number) { return !!round.value?.matched.includes(index); }
function unavailable(index: number) {
  return !playing.value || !!round.value?.resolveAt || visible(index);
}
function cardLabel(index: number, value: string) {
  return visible(index) ? `${matched(index) ? 'Найденная пара: ' : ''}${cardName(value)}` : `Закрытая карта ${index + 1}`;
}
onBeforeUnmount(stopClock);
</script>

<template>
  <section class="pairs-panel" aria-label="Игра в пары">
    <header class="pairs-header">
      <div class="pairs-heading">
        <span class="pairs-icon" aria-hidden="true"><UIcon name="i-lucide-layout-grid" /></span>
        <div><h2>Игра в пары</h2><p>Найдите одинаковые карты до окончания времени.</p></div>
      </div>
      <span class="pairs-tag">Игра на память</span>
    </header>

    <div class="pairs-body">
      <div class="pairs-controls">
        <fieldset class="pairs-levels">
          <legend>Размер поля</legend>
          <div class="pairs-level-options">
            <button v-for="level in BOARD_SIZES" :key="level" type="button"
              :class="{ 'is-active': size === level }" :aria-pressed="size === level"
              :title="`${difficultyNames[level]} — ${formatTime(secondsForSize(level))}`"
              @click="selectSize(level)">
              {{ level }} × {{ level }}
            </button>
          </div>
          <p class="pairs-level-caption">{{ difficultyNames[size] }} · {{ size * size / 2 }} пар · {{ formatTime(secondsForSize(size)) }}</p>
          <p v-if="playing" class="pairs-level-caption">При смене размера текущая партия сбрасывается.</p>
        </fieldset>
        <button class="pairs-start" type="button" @click="start">
          <UIcon :name="playing ? 'i-lucide-rotate-ccw' : 'i-lucide-play'" aria-hidden="true" />
          {{ playing ? 'Начать заново' : round ? 'Сыграть ещё раз' : 'Начать игру' }}
        </button>
      </div>

      <div class="pairs-stats">
        <div><span>Осталось времени</span><strong :class="{ 'pairs-urgent': playing && timeLeft <= 10 }">{{ formatTime(timeLeft) }}</strong></div>
        <div><span>Найдено пар</span><strong>{{ foundPairs }} <small>/ {{ totalPairs }}</small></strong></div>
        <div><span>Ходы</span><strong>{{ round?.moves ?? 0 }}</strong></div>
      </div>
      <div class="pairs-track" role="progressbar" aria-label="Оставшееся время" :aria-valuenow="timeLeft" :aria-valuemin="0" :aria-valuemax="timeLimit">
        <div :style="{ width: `${progress}%` }" :class="{ 'is-urgent': playing && timeLeft <= 10 }" />
      </div>

      <div v-if="!round" class="pairs-preview" aria-hidden="true">
        <img :src="`${assetRoot}Revers.png`" alt="" class="preview-back" />
        <img :src="`${assetRoot}K_ch.png`" alt="" class="preview-front" />
        <img :src="`${assetRoot}K_ch.png`" alt="" class="preview-match" />
      </div>
      <p v-if="!round" class="pairs-instructions">Открывайте по две карты. Совпавшие пары остаются открытыми.</p>
      <div v-else class="pairs-board" :style="boardStyle" role="group" aria-label="Игровое поле">
        <button v-for="(value, index) in round.deck" :key="index" type="button"
          class="pairs-card" :class="{ 'is-open': visible(index), 'is-matched': matched(index), 'is-mismatch': round.resolveAt !== null && round.open.includes(index) }"
          :aria-label="cardLabel(index, value)" :aria-disabled="unavailable(index)" @click="flip(index)">
          <img :src="`${assetRoot}${visible(index) ? `${value}.png` : 'Revers.png'}`" alt="" draggable="false" />
          <span v-if="matched(index)" class="pairs-match-indicator" aria-hidden="true">✓</span>
        </button>
      </div>
      <p v-if="resultText" class="pairs-result" :class="{ 'is-win': round?.status === 'won' }" role="status">{{ resultText }}</p>
      <p v-else-if="playing" class="pairs-instructions">Выберите две карты, чтобы найти пару.</p>
    </div>
  </section>
</template>

<style scoped>
.pairs-panel { min-width: 0; border: 1px solid var(--cs-line); border-radius: 18px; background: var(--cs-panel); color: var(--cs-text); box-shadow: var(--cs-shadow); overflow: hidden; }
.pairs-header { padding: 20px 24px; background: var(--cs-raised); border-bottom: 1px solid var(--cs-line); display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.pairs-heading { display: flex; align-items: center; gap: 12px; min-width: 0; }
.pairs-icon { display: grid; place-items: center; flex: 0 0 42px; height: 42px; border-radius: 11px; background: var(--cs-icon); color: var(--cs-accent); font-size: 23px; }
.pairs-heading h2 { margin: 0; font-size: 1.2rem; font-weight: 750; letter-spacing: -.025em; }
.pairs-heading p, .pairs-level-caption, .pairs-instructions { color: var(--cs-muted); font-size: .82rem; line-height: 1.5; margin: 3px 0 0; }
.pairs-tag { color: var(--cs-muted); font-size: .72rem; border: 1px solid var(--cs-line); border-radius: 999px; padding: 4px 10px; }
.pairs-body { padding: 20px 24px 24px; }
.pairs-controls { display: flex; gap: 16px; align-items: center; justify-content: space-between; flex-wrap: wrap; }
.pairs-levels { border: 0; padding: 0; margin: 0; min-width: 0; }
.pairs-levels legend { font-weight: 650; font-size: .82rem; margin-bottom: 8px; }
.pairs-level-options { display: flex; gap: 5px; flex-wrap: wrap; }
.pairs-level-options button { min-height: 34px; padding: 5px 9px; border: 1px solid var(--cs-line); border-radius: 7px; color: var(--cs-text); background: var(--cs-field); font-size: .8rem; font-weight: 600; cursor: pointer; }
.pairs-level-options button.is-active { background: var(--cs-selection); border-color: var(--cs-accent); color: var(--cs-accent); }
.pairs-level-options button:disabled { cursor: default; opacity: .65; }
.pairs-level-options button.is-active:disabled { opacity: 1; }
.pairs-start { display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 10px 15px; border: 1px solid transparent; border-radius: 9px; background: var(--cs-button); color: var(--cs-button-text); font-weight: 650; font-size: .85rem; cursor: pointer; white-space: nowrap; }
.pairs-start:hover { filter: brightness(1.08); }
.pairs-stats { display: grid; grid-template-columns: 1.2fr 1fr .8fr; gap: 9px; margin-top: 20px; }
.pairs-stats > div { min-width: 0; border: 1px solid var(--cs-line); background: var(--cs-field); border-radius: 9px; padding: 11px 12px; }
.pairs-stats span { display: block; font-size: .72rem; color: var(--cs-muted); }
.pairs-stats strong { display: block; font-size: 1.48rem; line-height: 1.2; margin-top: 5px; font-variant-numeric: tabular-nums; font-weight: 750; }
.pairs-stats small { font-size: .9rem; font-weight: 500; color: var(--cs-muted); }
.pairs-stats .pairs-urgent { color: var(--cs-danger); }
.pairs-track { height: 5px; margin: 12px 0 20px; border-radius: 5px; background: var(--cs-line); overflow: hidden; }
.pairs-track > div { height: 100%; border-radius: inherit; background: var(--cs-accent); transition: width .2s linear; }
.pairs-track > div.is-urgent { background: var(--cs-danger); }
.pairs-preview { height: 162px; display: flex; align-items: center; justify-content: center; isolation: isolate; }
.pairs-preview img { display: block; width: 83px; height: 127px; object-fit: contain; border-radius: 8px; box-shadow: 0 6px 14px #0c17243a; }
.preview-back { transform: rotate(-15deg) translateX(14px); }
.preview-front { transform: translateY(-7px); z-index: 1; }
.preview-match { transform: rotate(15deg) translateX(-14px); }
.pairs-instructions { text-align: center; margin-top: 15px; }
.pairs-board { display: grid; grid-template-columns: repeat(var(--pair-size), minmax(0, 1fr)); gap: clamp(3px, .65vw, 7px); width: min(100%, var(--pair-board-width)); margin: 0 auto; }
.pairs-card { position: relative; display: block; min-width: 0; aspect-ratio: 166 / 254; padding: 0; border: 1px solid var(--cs-line); border-radius: 6px; background: var(--cs-raised); overflow: hidden; cursor: pointer; box-shadow: 0 2px 5px #0c172425; transition: transform .12s ease, border-color .12s ease; }
.pairs-card img { display: block; width: 100%; height: 100%; object-fit: fill; }
.pairs-card:not([aria-disabled=true]):hover { transform: translateY(-2px); border-color: var(--cs-accent); }
.pairs-card[aria-disabled=true] { cursor: default; }
.pairs-card.is-open { border-color: var(--cs-accent); }
.pairs-card.is-matched { border-color: var(--cs-success); box-shadow: 0 0 0 1px var(--cs-success); }
.pairs-card.is-mismatch { border-color: var(--cs-danger); box-shadow: 0 0 0 1px var(--cs-danger); }
.pairs-match-indicator { position: absolute; right: 0; bottom: 0; border-radius: 5px 0 0; background: #166534; color: white; line-height: 1.2; font-size: clamp(8px, 1vw, 12px); padding: 1px 3px; }
.pairs-result { text-align: center; padding: 12px; margin: 16px 0 0; border: 1px solid var(--cs-line); border-radius: 8px; color: var(--cs-text); background: var(--cs-raised); font-size: .9rem; font-weight: 650; }
.pairs-result.is-win { border-color: var(--cs-success); }
@media (max-width: 560px) { .pairs-header, .pairs-body { padding: 14px; } .pairs-stats > div { padding: 9px 7px; } .pairs-stats strong { font-size: 1.2rem; } .pairs-tag { display: none; } }
@media (prefers-reduced-motion: reduce) { .pairs-card, .pairs-track > div { transition: none; } }
</style>
