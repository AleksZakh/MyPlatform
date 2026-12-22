<script lang="ts">
// One observer per module. Only cells that no longer fit need a tooltip.
const measurements = new WeakMap<Element, () => void>()
let observer: ResizeObserver | undefined

function observe(box: HTMLElement, measure: () => void) {
  if (typeof ResizeObserver === 'undefined') {
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }
  observer ??= new ResizeObserver(entries => {
    for (const entry of entries) measurements.get(entry.target)?.()
  })
  measurements.set(box, measure)
  observer.observe(box)
  return () => {
    observer?.unobserve(box)
    measurements.delete(box)
  }
}
</script>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps<{ text: string; action?: 'code' | 'files' }>()
const emit = defineEmits<{ activate: [] }>()
const box = ref<HTMLElement>()
const line = ref<HTMLElement>()
const open = ref(false)
const clipped = ref(false)
const text = computed(() => props.text.trim() || '—')
const firstLine = computed(() => text.value.split(/[\r\n\u2028\u2029]/, 1)[0]!)
const multiline = computed(() => firstLine.value !== text.value)
const preview = computed(() => multiline.value ? firstLine.value.trimEnd() + '…' : text.value)
const label = computed(() => props.action === 'code' ? 'Открыть документ ' + text.value
  : props.action === 'files' ? 'Вложения и ссылки. Количество ' + text.value : text.value)

function measure() {
  const el = line.value
  if (!el || !el.isConnected) return
  clipped.value = text.value !== '—' && (multiline.value || el.scrollWidth > el.clientWidth)
  if (!clipped.value) open.value = false
}

let stop: (() => void) | undefined
onMounted(() => {
  if (box.value) stop = observe(box.value, measure)
})
onBeforeUnmount(() => stop?.())
watch([text, () => props.action], measure, { flush: 'post' })

function activate() {
  if (props.action) {
    open.value = false
    emit('activate')
  } else open.value = true
}
</script>

<template>
  <span ref="box" class="rrd-text-box">
    <UTooltip v-if="clipped || action" v-model:open="open" :disabled="!clipped" :delay-duration="170"
      :disable-hoverable-content="false" :disable-closing-trigger="!action"
      :content="{ side: 'bottom', sideOffset: 5, collisionPadding: 10, hideWhenDetached: true }"
      :ui="{ content: 'block h-auto p-0 rounded-lg shadow-lg text-sm select-text z-[90]' }">
      <button type="button" class="rrd-text-trigger" :class="{ 'rrd-cell-action': action }"
        :aria-label="label" @click.stop="activate" @dblclick="action && $event.stopPropagation()">
        <Icon v-if="action === 'files'" name="lucide:paperclip" size="14" class="shrink-0" aria-hidden="true"/>
        <span ref="line" class="rrd-text-line">{{ preview }}</span>
        <Icon v-if="action === 'code'" name="lucide:external-link" size="13" class="shrink-0" aria-hidden="true"/>
      </button>
      <template #content>
        <div class="rrd-text-full">{{ text }}</div>
      </template>
    </UTooltip>
    <span v-else ref="line" class="rrd-text-line">{{ preview }}</span>
  </span>
</template>

<style scoped>
.rrd-text-box,.rrd-text-line{display:block;min-width:0;max-width:100%}
.rrd-text-line{white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
.rrd-text-trigger{display:flex;align-items:center;gap:4px;min-width:0;width:100%;font:inherit;color:inherit;text-align:left;cursor:help}
.rrd-text-trigger::after{content:"";position:absolute;inset:0;cursor:inherit}
.rrd-text-trigger:focus-visible{outline:2px solid var(--ui-primary);outline-offset:2px;border-radius:3px}
.rrd-text-trigger:is(:hover,:focus-visible) .rrd-text-line{text-decoration:underline dotted;text-underline-offset:3px}
.rrd-text-trigger.rrd-cell-action{color:var(--ui-primary);cursor:pointer}
.rrd-cell-action:is(:hover,:focus-visible) .rrd-text-line{text-decoration:underline}
.rrd-text-full{
  max-width:min(32rem,calc(100vw - 24px));max-height:min(42dvh,var(--reka-tooltip-content-available-height,42dvh));
  overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;
  white-space:pre-wrap;overflow-wrap:anywhere;padding:10px 14px;
  color:var(--space-erg-text,var(--ui-text));background:var(--space-erg-panel,var(--ui-bg));
  border:1px solid var(--space-erg-line,var(--ui-border));border-radius:8px
}
</style>
