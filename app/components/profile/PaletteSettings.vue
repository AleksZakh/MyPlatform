<script setup lang="ts">
import { SPACE_PALETTES, type SpacePalette } from '~~/shared/utils/space-palettes';
const model = defineModel<SpacePalette>({ required: true });
const props = defineProps<{ theme: 'system' | 'light' | 'dark'; highContrast: boolean }>();
const colorMode = useColorMode();
const previewMode = computed(() => props.theme === 'system' ? (colorMode.value === 'dark' ? 'dark' : 'light') : props.theme);
const info = computed(() => SPACE_PALETTES.find(item => item.id === model.value) ?? SPACE_PALETTES[0]!);
</script>

<template>
  <section class="space-palette-settings" aria-labelledby="space-palette-title">
    <div class="space-palette-controls">
      <h3 id="space-palette-title">Цветовая схема рабочих страниц</h3>
      <label for="space-palette-choice">Палитра</label>
      <select id="space-palette-choice" v-model="model">
        <option v-for="item in SPACE_PALETTES" :key="item.id" :value="item.id">{{ item.label }}</option>
      </select>
      <p>{{ info.description }}</p>
      <p v-if="highContrast">При повышенном контрасте используется специальная палитра. Выбранная схема сохранится для обычного режима.</p>
      <p>Изменения вступят в силу после нажатия «Применить».</p>
    </div>
    <div>
      <div class="space-palette-preview" :data-palette="model" :data-preview-theme="previewMode" aria-hidden="true">
        <div class="palette-demo-nav"><b>Space</b><span>Рабочая область</span></div>
        <div class="palette-demo-layout">
          <div class="palette-demo-side"><span>Главная</span><b>Реестр</b></div>
          <div class="palette-demo-main">
            <div class="palette-demo-head"><b>Реестр работ</b><span class="palette-demo-button">Создать</span></div>
            <div class="palette-demo-table">
              <div class="palette-demo-columns"><b>Работа</b><b>Статус</b></div>
              <div class="palette-demo-row"><span>Осмотр</span><span>✓ Выполнена</span></div>
              <div class="palette-demo-row palette-demo-selected"><span>Отчёт</span><span>В работе</span></div>
            </div>
          </div>
        </div>
      </div>
      <p class="palette-demo-caption">Предпросмотр · {{ previewMode === 'dark' ? 'тёмная' : 'светлая' }} тема. Пример интерфейса.</p>
    </div>
  </section>
</template>

<style scoped>
.space-palette-settings { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); align-items:start; gap:12px 18px; padding:12px; border:1px solid var(--profile-border,#c9d4e2); border-radius:8px; min-width:0; }
.space-palette-controls { min-width:0; }
.space-palette-controls h3 { font-weight:650; margin-bottom:6px; }
.space-palette-controls p, .palette-demo-caption { font-size:.75rem; color:var(--profile-muted,#546782); margin-top:6px; }
@media(max-width:800px) { .space-palette-settings { grid-template-columns:minmax(0,1fr); } }
</style>
