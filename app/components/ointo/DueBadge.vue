<script setup lang="ts">
import { computed } from 'vue'
import { deadline, type Due } from '~~/shared/ointo-metrology'
import { displayRegistryDate as fmt } from '~~/shared/ointo-registry'
const props=defineProps<{value?:Due|null;day:string;compact?:boolean}>()
const status=computed(()=>deadline(props.value,props.day))
const hint=computed(()=>[props.value?.type,props.value?.due?fmt(props.value.due):'',status.value.label].filter(Boolean).join(' · '))
</script>
<template>
  <span class="due" :class="{compact}" :data-tone="status.tone" :title="hint" :aria-label="hint">
    <span v-if="value?.due" class="due-date">{{ fmt(value.due) }}</span>
    <span class="due-state">{{ status.label }}</span>
  </span>
</template>
<style scoped>
.due{display:inline-flex;align-items:center;gap:8px;max-width:100%;font-variant-numeric:tabular-nums;flex-wrap:wrap}
.due-date{font-weight:650;white-space:nowrap}
.due-state{display:inline-flex;align-items:center;gap:5px;font-size:12px;line-height:1.4}
.due-state:before{content:'';width:8px;height:8px;border-radius:50%;flex:none;background:var(--tone)}
[data-tone=late]{--tone:#dc3949}[data-tone=soon]{--tone:#eb7714}[data-tone=near]{--tone:#deb315}[data-tone=good]{--tone:#219464}[data-tone=pause]{--tone:#82909c}
[data-tone=none] .due-state:before{display:none}
[data-tone=none]{color:var(--work-muted)}
.due:not(.compact) .due-state{border-radius:5px;padding:3px 7px;background:color-mix(in srgb,var(--tone,#8595a5) 13%,transparent)}
.compact{display:grid;justify-items:start;gap:0;font-size:12px}
.compact .due-state{font-size:11px;white-space:normal;text-align:left}
.compact .due-state:before{width:7px;height:7px}
</style>
