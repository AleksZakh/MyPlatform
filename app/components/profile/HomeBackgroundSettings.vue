<script setup lang="ts">
import { HOME_BACKGROUND_SLIDES, HOME_BACKGROUND_INTERVALS, type HomeBackgroundSettings } from '~~/shared/utils/home-background';

const model = defineModel<HomeBackgroundSettings>({ required: true });
const props = defineProps<{ highContrast: boolean }>();

// The object belongs to the profile draft. Apply/reset are handled by the existing profile form.
function change<K extends keyof HomeBackgroundSettings>(key: K, value: HomeBackgroundSettings[K]) {
  model.value = { ...model.value, [key]: value };
}
</script>

<template>
  <section class="profile-home-background" aria-labelledby="profile-home-background-heading">
    <div class="profile-home-background__heading">
      <div>
        <h3 id="profile-home-background-heading">Фон главной страницы</h3>
        <p>Персональные настройки фоновых изображений Space.</p>
      </div>
      <label class="profile-home-background__check">
        <input type="checkbox" :checked="model.enabled" @change="change('enabled', ($event.target as HTMLInputElement).checked)">
        Слайдшоу
      </label>
    </div>
    <div class="profile-home-background__controls">
      <label>Смена изображений
        <select :value="model.intervalSeconds" :disabled="!model.enabled" @change="change('intervalSeconds', Number(($event.target as HTMLSelectElement).value) as HomeBackgroundSettings['intervalSeconds'])">
          <option v-for="seconds in HOME_BACKGROUND_INTERVALS" :key="seconds" :value="seconds">{{ seconds }} сек.</option>
        </select>
      </label>
      <label>Порядок
        <select :value="model.order" :disabled="!model.enabled" @change="change('order', ($event.target as HTMLSelectElement).value as HomeBackgroundSettings['order'])">
          <option value="sequential">Последовательно</option>
          <option value="random">Случайный</option>
        </select>
      </label>
      <label>Плавные переходы
        <select :value="model.animation" :disabled="!model.enabled" @change="change('animation', ($event.target as HTMLSelectElement).value as HomeBackgroundSettings['animation'])">
          <option value="system">Как в системе</option>
          <option value="on">Включены</option>
          <option value="off">Выключены</option>
        </select>
      </label>
      <label class="profile-home-background__check profile-home-background__zoom">
        <input type="checkbox" :checked="model.zoom" :disabled="!model.enabled || model.animation === 'off'" @change="change('zoom', ($event.target as HTMLInputElement).checked)">
        Плавное приближение
      </label>
    </div>
    <fieldset class="profile-home-background__choices">
      <legend>{{ model.enabled ? 'Первое изображение (и фон при выключении слайдшоу)' : 'Постоянное фоновое изображение' }}</legend>
      <div class="profile-home-background__tiles">
        <label v-for="slide in HOME_BACKGROUND_SLIDES" :key="slide.id" class="profile-home-background__tile" :class="{ 'profile-home-background__tile--active': model.fixedSlide === slide.id }">
          <img :src="slide.src" alt="" loading="lazy" decoding="async" width="144" height="64">
          <span><input type="radio" name="space-profile-home-background" :value="slide.id" :checked="model.fixedSlide === slide.id" @change="change('fixedSlide', slide.id)">{{ slide.label }}</span>
        </label>
      </div>
    </fieldset>
    <p class="profile-home-background__hint" v-if="props.highContrast">При повышенном контрасте фон скрыт. Настройки сохраняются и будут действовать при обычном контрасте.</p>
    <p v-else class="profile-home-background__hint">Без анимации изображения меняются мгновенно. В режиме «Как в системе» учитываются настройки доступности браузера. Нажмите «Применить», чтобы сохранить изменения.</p>
  </section>
</template>

<style scoped>
.profile-home-background { min-width: 0; display: grid; gap: 9px; padding: 12px; border: 1px solid var(--profile-border, var(--space-field-border, #c9d4e2)); border-radius: 8px; background: var(--profile-subtle, var(--ui-bg-muted, #eaf0f6)); }
.profile-home-background__heading { display: flex; justify-content: space-between; align-items: center; gap: 8px 16px; flex-wrap: wrap; }
.profile-home-background__heading h3 { margin: 0 0 2px; font-weight: 650; }
.profile-home-background__heading p, .profile-home-background__hint { margin: 0; font-size: .75rem; color: var(--profile-muted, var(--ui-text-muted, #546782)); }
.profile-home-background__controls { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)) minmax(0, .9fr); gap: 8px 12px; align-items: end; }
.profile-home-background__controls label { min-width: 0; font-size: .8125rem; }
.profile-home-background__controls select { min-height: 32px; }
.profile-home-background__check { display: flex; align-items: center; gap: 7px; cursor: pointer; min-width: 0; }
.profile-home-background__zoom { min-height: 32px; }
.profile-home-background__choices { padding: 0; border: 0; margin: 0; min-width: 0; }
.profile-home-background__choices legend { font-size: .8125rem; font-weight: 600; margin-bottom: 6px; }
.profile-home-background__tiles { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }
.profile-home-background__tile { min-width: 0; border: 1px solid var(--profile-border, #94a3b8); background: var(--profile-panel, var(--ui-bg, #fff)); border-radius: 6px; padding: 3px; cursor: pointer; display: flex; flex-direction: column; gap: 3px; }
.profile-home-background__tile--active { border-color: var(--profile-accent, #2463ad); box-shadow: inset 0 0 0 1px var(--profile-accent, #2463ad); }
.profile-home-background__tile img { width: 100%; height: 56px; object-fit: cover; border-radius: 3px; }
.profile-home-background__tile span { display: flex; align-items: flex-start; gap: 4px; font-size: .7rem; line-height: 1.25; min-height: 2.5em; overflow-wrap: anywhere; }
.profile-home-background .profile-home-background__tile input[type=radio] { display: inline-block; flex: none; width: 12px; height: 12px; min-height: 0; padding: 0; border: 0; background: transparent; accent-color: var(--profile-accent, #2463ad); margin: 1px 0 0; }
.profile-home-background :disabled { opacity: .6; cursor: not-allowed; }
.profile-home-background__tile:focus-within { outline: 2px solid var(--profile-accent, #2463ad); outline-offset: 2px; }
@media (max-width: 900px) { .profile-home-background__controls { grid-template-columns: repeat(2,minmax(0,1fr)); } .profile-home-background__tiles { grid-template-columns: repeat(3,minmax(0,1fr)); } }
@media (max-width: 520px) { .profile-home-background__controls { grid-template-columns: minmax(0,1fr); } .profile-home-background__tiles { grid-template-columns: repeat(2,minmax(0,1fr)); } }
@media (forced-colors: active) { .profile-home-background__tile--active { outline: 2px solid Highlight; } }
</style>
