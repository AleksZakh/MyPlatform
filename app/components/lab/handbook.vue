<template>
  <UTabs
    v-model="activeTab"
    :items="visibleItems"
    orientation="vertical"
    class="ulk-handbook absolute inset-0"
    color="info"
    variant="link"
    :ui="{
      root: 'flex gap-2 min-w-0 min-h-0',
      list: 'ulk-handbook-list',
      trigger: 'ulk-handbook-trigger',
      label: 'ulk-handbook-label',
      content: 'ulk-handbook-content relative min-w-0 min-h-0 flex-1 rounded-xl border border-default shadow-sm',
      leadingIcon: 'ulk-handbook-icon',
    }"
  >
    <template #plp>
      <ResourceGate v-if="activeTab === 'plp'" resource="lab.plps"><LabPlpForm /></ResourceGate>
    </template>
    <template #materials>
      <ResourceGate v-if="activeTab === 'materials'" resource="lab.materials"><LabMaterialsForm /></ResourceGate>
    </template>
    <template #organizations>
      <SharedHandbookSection v-if="activeTab === 'organizations'" section="organizations" />
    </template>
    <template #objects>
      <SharedHandbookSection v-if="activeTab === 'objects'" section="objects" />
    </template>
    <template #contracts>
      <ResourceGate v-if="activeTab === 'contracts'" :resource="RESOURCE"><RrdDictionaries section="contracts" /></ResourceGate>
    </template>
    <template #layers>
      <ResourceGate v-if="activeTab === 'layers'" :resource="RESOURCE"><RrdDictionaries section="layers" /></ResourceGate>
    </template>
    <template #types>
      <ResourceGate v-if="activeTab === 'types'" :resource="RESOURCE"><RrdDictionaries section="types" /></ResourceGate>
    </template>
    <template #concrete>
      <ResourceGate v-if="activeTab === 'concrete'" :resource="RESOURCE"><ConcreteCatalog /></ResourceGate>
    </template>
    <template #duplicates>
      <div v-if="canMerge&&activeTab==='duplicates'" class="flex flex-col items-center justify-center gap-3 h-full p-5 bg-default text-center">
        <Icon name="lucide:combine" size="38" class="text-primary"/>
        <h2 class="text-xl font-semibold">Поиск и слияние дублей</h2>
        <p class="text-sm text-muted">Сравните карточки и проверьте связи перед объединением.</p>
        <UButton icon="lucide:search" @click="showMerge=true">Открыть поиск дублей</UButton>
      </div>
    </template>
  </UTabs>
  <MergeWindow v-if="canMerge&&showMerge" @close="showMerge=false"/>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import MergeWindow from './duplicates/MergeWindow.vue';
import SharedHandbookSection from './reviewed-documents/SharedHandbookSection.vue';
import ConcreteCatalog from './reviewed-documents/ConcreteCatalog.vue';
import RrdDictionaries from '~/components/lab/reviewed-documents/Dictionaries.vue';
import ResourceGate from '~/components/access/ResourceGate.vue';
import { REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE as RESOURCE } from '~~/shared/lab-reviewed-documents/catalog';
const activeTab = ref('plp');
const items = [
  { label: 'ПЛП', icon: 'lucide:truck', slot: 'plp', value: 'plp' },
  { label: 'Материалы', icon: 'streamline-freehand-color:module-building-blocks', slot: 'materials', value: 'materials' },
  { label: 'Организации', icon: 'streamline-ultimate:factory-building-1', slot: 'organizations', value: 'organizations' },
  { label: 'Объекты', icon: 'streamline-freehand-color:worldwide-web-location-pin', slot: 'objects', value: 'objects' },
  { label: 'Договоры', icon: 'lucide:file-text', slot: 'contracts', value: 'contracts' },
  { label: 'Слои / конструктивы', icon: 'lucide:layers', slot: 'layers', value: 'layers' },
  { label: 'Коды документов', icon: 'lucide:tags', slot: 'types', value: 'types' },
  { label: 'Бетонные смеси', icon: 'lucide:sliders-horizontal', slot: 'concrete', value: 'concrete' },
];
const canMerge=ref(false),showMerge=ref(false)
const visibleItems=computed(()=>canMerge.value?[...items,{label:'Поиск дублей',icon:'lucide:combine',slot:'duplicates',value:'duplicates'}]:items)
onMounted(async()=>{
  try{canMerge.value=(await $fetch<{allowed:boolean}>('/api/lab/duplicates/access',{retry:0})).allowed}
  catch{canMerge.value=false}
})
watch(activeTab,v=>{showMerge.value=canMerge.value&&v==='duplicates'})
</script>

<style scoped>
.ulk-handbook { min-width: 0; min-height: 0; }
.ulk-handbook :deep(.ulk-handbook-list) {
  box-sizing: border-box;
  width: 210px;
  flex: 0 0 210px;
  align-self: stretch;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  justify-content: flex-start;
  gap: 3px;
  min-height: 0;
  padding: 5px;
  overflow-x: hidden;
  overflow-y: auto;
  border: 1px solid var(--space-erg-line, var(--ui-border));
  border-radius: 8px;
  background: var(--space-erg-raised, var(--ui-bg-elevated));
}
.ulk-handbook :deep(.ulk-handbook-trigger) {
  box-sizing: border-box;
  width: 100%;
  max-width: none;
  min-width: 0;
  min-height: 43px;
  flex: 0 0 auto;
  display: flex;
  flex-direction: row;
  justify-content: flex-start;
  align-items: center;
  gap: 9px;
  padding: 7px 9px;
  text-align: left;
  white-space: normal;
  border-radius: 5px;
}
.ulk-handbook :deep(.ulk-handbook-label) {
  min-width: 0;
  flex: 1;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.25;
  white-space: normal;
  overflow-wrap: anywhere;
}
.ulk-handbook :deep(.ulk-handbook-icon) { width: 24px; height: 24px; flex: 0 0 24px; }
.ulk-handbook :deep(.ulk-handbook-content) {
  height: 100%;
  min-width: 0;
  overflow: hidden;
  background: var(--space-erg-panel, var(--ui-bg));
}
@media (max-width: 900px) {
  .ulk-handbook :deep(.ulk-handbook-list) { width: 166px; flex-basis: 166px; }
  .ulk-handbook :deep(.ulk-handbook-trigger) { gap: 6px; padding-inline: 5px; }
}
</style>
