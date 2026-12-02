<script setup lang="ts">
import { GLASS_BLUR_MAX, GLASS_TRANSPARENCY_MAX, resolveGlassSettings, type GlassStyle } from '~~/shared/utils/space-glass-settings';
const props = defineProps<{ styleMode: GlassStyle; highContrast: boolean }>();
const transparency = defineModel<number | null>('transparency', { required: true });
const blur = defineModel<number | null>('blur', { required: true });
const disabled = computed(() => props.styleMode === 'solid' || props.highContrast);
const effective = computed(() => resolveGlassSettings(props.styleMode, transparency.value, blur.value));
const demoStyle = computed(() => ({
  '--glass-demo-opacity': `${100 - (disabled.value ? 0 : effective.value.transparency)}%`,
  '--glass-demo-blur': `${disabled.value ? 0 : effective.value.blur}px`,
}));
function reset() { transparency.value = null; blur.value = null; }
</script>
<template>
  <section class="space-glass-preferences" aria-labelledby="space-glass-preferences-title">
    <div class="space-glass-settings-heading">
      <strong id="space-glass-preferences-title">Прозрачность и размытие</strong>
      <button type="button" class="space-glass-reset" :disabled="transparency===null&&blur===null" @click="reset">По умолчанию</button>
    </div>
    <div class="space-glass-controls">
      <label for="space-glass-transparency">Прозрачность поверхности: {{ effective.transparency }}%
        <input id="space-glass-transparency" type="range" min="0" :max="GLASS_TRANSPARENCY_MAX" step="1" :value="effective.transparency" :disabled="disabled" @input="transparency = Number(($event.target as HTMLInputElement).value)" />
        <small>0% — непрозрачная, 25% — максимально прозрачная.</small>
      </label>
      <label for="space-glass-blur">Размытие фона: {{ effective.blur }} px
        <input id="space-glass-blur" type="range" min="0" :max="GLASS_BLUR_MAX" step="1" :value="effective.blur" :disabled="disabled" @input="blur = Number(($event.target as HTMLInputElement).value)" />
        <small>Действует на общих стеклянных панелях, не на каждой книге.</small>
      </label>
    </div>
    <div class="space-glass-demo" :style="demoStyle" aria-hidden="true">
      <div class="space-glass-demo-card">Предпросмотр стеклянной поверхности <small>Новости Space</small></div>
    </div>
    <small>Изменения сохраняются кнопкой «Применить». Рабочие таблицы, окна и форма входа не меняются. При повышенном контрасте или системном ограничении прозрачности стекло отключается.</small>
  </section>
</template>
<style scoped>
.space-glass-preferences{border:1px solid var(--profile-border,#a9bbcb);border-radius:7px;min-width:0;padding:10px;display:grid;gap:8px;color:var(--profile-text,#243447)}
.space-glass-settings-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.space-glass-reset{padding:3px 8px;border:1px solid var(--profile-border,#a9bbcb);border-radius:5px;font-size:.78rem;color:inherit;background:var(--profile-panel,#fff);cursor:pointer}.space-glass-reset:disabled{opacity:.55;cursor:default}
.space-glass-controls{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.space-glass-controls input[type=range]{width:100%;min-width:0;accent-color:var(--profile-accent,#356b9b);padding:0;box-shadow:none;border:0;background:transparent}.space-glass-controls label{min-width:0}
.space-glass-preferences small{display:block;font-size:.76rem;line-height:1.4;color:var(--profile-muted,#52657a)}
.space-glass-demo{padding:7px;border-radius:6px;background:linear-gradient(125deg,#537794 20%,#9db8cc 20%,#c6d5e1 45%,#69899e 45%,#355973 75%,#b8ccd9 75%);overflow:hidden}
.space-glass-demo-card{padding:6px 10px;border:1px solid var(--profile-border,#a9bbcb);border-radius:5px;color:var(--profile-text,#243447);background:var(--profile-panel,#fff);background:color-mix(in srgb,var(--profile-panel,#fff) var(--glass-demo-opacity),transparent);backdrop-filter:blur(var(--glass-demo-blur));font-size:.83rem}
@media(max-width:640px){.space-glass-controls{grid-template-columns:1fr}}
@media(prefers-reduced-transparency:reduce),(forced-colors:active){.space-glass-demo-card{background:var(--profile-panel,#fff);backdrop-filter:none}}
</style>
