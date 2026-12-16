<template>
  <UTabs
    v-model="activeTab"
    :items="items"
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
    <template #manufacturers>
      <ResourceGate v-if="activeTab === 'manufacturers'" resource="lab.manufacturers"><LabManufacturersForm /></ResourceGate>
    </template>
    <template #objects>
      <ResourceGate v-if="activeTab === 'objects'" resource="lab.test-objects"><LabObjectsForm /></ResourceGate>
    </template>
    <template #contracts>
      <ResourceGate v-if="activeTab === 'contracts'" :resource="RESOURCE"><RrdDictionaries section="contracts" /></ResourceGate>
    </template>
    <template #counterparties>
      <ResourceGate v-if="activeTab === 'counterparties'" :resource="RESOURCE"><RrdDictionaries section="counterparties" /></ResourceGate>
    </template>
    <template #layers>
      <ResourceGate v-if="activeTab === 'layers'" :resource="RESOURCE"><RrdDictionaries section="layers" /></ResourceGate>
    </template>
    <template #types>
      <ResourceGate v-if="activeTab === 'types'" :resource="RESOURCE"><RrdDictionaries section="types" /></ResourceGate>
    </template>
    <template #relations>
      <ResourceGate v-if="activeTab === 'relations'" :resource="RESOURCE"><RrdDictionaries section="relations" /></ResourceGate>
    </template>
  </UTabs>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import RrdDictionaries from '~/components/lab/reviewed-documents/Dictionaries.vue';
import ResourceGate from '~/components/access/ResourceGate.vue';
import { REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE as RESOURCE } from '~~/shared/lab-reviewed-documents/catalog';
const activeTab = ref('plp');
const items = [
  { label: 'ПЛП', icon: 'lucide:truck', slot: 'plp', value: 'plp' },
  { label: 'Материалы', icon: 'streamline-freehand-color:module-building-blocks', slot: 'materials', value: 'materials' },
  { label: 'Производители', icon: 'streamline-ultimate:factory-building-1', slot: 'manufacturers', value: 'manufacturers' },
  { label: 'Объекты', icon: 'streamline-freehand-color:worldwide-web-location-pin', slot: 'objects', value: 'objects' },
  { label: 'Договоры', icon: 'lucide:file-text', slot: 'contracts', value: 'contracts' },
  { label: 'Организации РРД', icon: 'lucide:building-2', slot: 'counterparties', value: 'counterparties' },
  { label: 'Слои / конструктивы', icon: 'lucide:layers', slot: 'layers', value: 'layers' },
  { label: 'Коды документов', icon: 'lucide:tags', slot: 'types', value: 'types' },
  { label: 'Карточки объектов РРД', icon: 'lucide:building', slot: 'relations', value: 'relations' },
];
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
