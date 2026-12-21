<script setup lang="ts">
withDefaults(defineProps<{title:string;icon:string;busy?:boolean;expanded?:boolean}>(), { expanded: undefined })
defineEmits<{close:[];'toggle-size':[]}>()
</script>
<template>
  <div class="rrd-head">
    <span class="rrd-symbol"><Icon :name="icon" size="21"/></span>
    <h2>{{ title }}</h2>
    <UButton v-if="expanded !== undefined" type="button" variant="outline" color="neutral"
      :aria-label="expanded ? 'Свернуть окно' : 'Развернуть окно'" :aria-pressed="expanded"
      @click="$emit('toggle-size')">{{ expanded ? 'Свернуть' : 'Развернуть' }}</UButton>
    <UButton color="neutral" variant="ghost" icon="lucide:x" aria-label="Закрыть" :disabled="busy" @click="$emit('close')"/>
  </div>
</template>
<style scoped>
.rrd-head{display:flex;align-items:center;width:100%;min-width:0;gap:11px}
.rrd-head h2{font-size:clamp(17px,1.55vw,22px);line-height:1.23;flex:1;min-width:0;font-weight:700;letter-spacing:-.02em}
.rrd-symbol{display:grid;place-items:center;width:36px;height:36px;flex:none;border-radius:9px;color:var(--ui-primary,#215bd8);background:color-mix(in srgb,currentColor 10%,var(--ui-bg,#fff))}
@media(max-width:560px){
  .rrd-head{gap:6px}
  .rrd-symbol{display:none}
  .rrd-head h2{font-size:15px;overflow-wrap:anywhere}
}
</style>
