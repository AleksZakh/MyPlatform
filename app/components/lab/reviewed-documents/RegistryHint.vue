<script setup lang="ts">
import { computed, ref } from 'vue'
import { registryComponents, type RegistryRow } from '~~/shared/lab-reviewed-documents/registry'

const props = defineProps<{ row: RegistryRow; kind: 'materials' | 'layer' }>()
const open = ref(false)
const composition = computed(() => registryComponents(props.row))
const layer = computed(() => props.row.constructionLayer?.name?.trim() || props.row.constructionLayerText?.trim())
const available = computed(() => props.kind === 'materials' ? composition.value.entries.length > 0 : !!layer.value && !/^[—–-]$/.test(layer.value))
const label = computed(() => props.kind === 'materials'
  ? 'Материалы и производители. Материалов ' + composition.value.count
  : 'Слой / конструктив. ' + layer.value)
</script>

<template>
  <UTooltip v-if="available" v-model:open="open" :delay-duration="170"
    :disable-hoverable-content="false" :disable-closing-trigger="true"
    :content="{ side: 'bottom', sideOffset: 5, collisionPadding: 10, hideWhenDetached: true }"
    :ui="{ content: 'block h-auto p-0 rounded-lg shadow-lg text-sm select-text z-[90]' }">
    <button type="button" class="rrd-hint" :class="{ 'rrd-count': kind === 'materials' }"
      :aria-label="label" @click="open = true">
      <span v-if="kind === 'materials'">{{ composition.count || '—' }}</span>
      <span v-else class="rrd-layer">{{ layer }}</span>
    </button>
    <template #content>
      <div v-if="kind === 'materials'" class="rrd-hint-panel rrd-pairs">
        <table aria-label="Материалы и производители">
          <thead><tr><th scope="col">Материал</th><th scope="col">Производитель</th></tr></thead>
          <tbody>
            <tr v-for="line in composition.entries" :key="line.position">
              <td>{{ line.material?.name || '—' }}</td>
              <td>{{ line.manufacturer?.name || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="rrd-hint-panel rrd-layer-full">{{ layer }}</div>
    </template>
  </UTooltip>
  <span v-else>—</span>
</template>

<style scoped>
.rrd-hint{display:block;width:100%;min-width:0;text-align:left;cursor:help;font:inherit;color:inherit}
.rrd-hint::after{content:"";position:absolute;inset:0;cursor:help}
.rrd-hint:focus-visible{outline:2px solid var(--ui-primary);outline-offset:2px;border-radius:3px}
.rrd-count{color:var(--space-erg-accent,var(--ui-primary));font-weight:600;font-variant-numeric:tabular-nums}
.rrd-count span,.rrd-hint:is(:hover,:focus-visible) .rrd-layer{text-decoration:underline dotted;text-underline-offset:3px}
.rrd-layer{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.rrd-hint-panel{
  max-height:min(42dvh,var(--reka-tooltip-content-available-height,42dvh));
  overflow:auto;overscroll-behavior:contain;overflow-wrap:anywhere;white-space:normal;
  color:var(--space-erg-text,var(--ui-text));background:var(--space-erg-panel,var(--ui-bg));
  border:1px solid var(--space-erg-line,var(--ui-border));border-radius:8px;scrollbar-width:thin
}
.rrd-layer-full{max-width:min(32rem,calc(100vw - 24px));white-space:pre-line;padding:10px 14px}
.rrd-pairs{width:min(38rem,calc(100vw - 24px))}
.rrd-pairs table{width:100%;table-layout:fixed;border-spacing:0;border-collapse:separate;font:inherit}
.rrd-pairs td,.rrd-pairs th{padding:7px 12px;vertical-align:top;text-align:left}
.rrd-pairs th{position:sticky;top:0;color:var(--space-erg-text,var(--ui-text-highlighted));background:var(--space-erg-raised,var(--ui-bg-elevated));font-weight:600}
.rrd-pairs td{border-top:1px solid var(--space-erg-line,var(--ui-border))}
.rrd-pairs :is(td,th)+:is(td,th){border-left:1px solid var(--space-erg-line,var(--ui-border))}
</style>
