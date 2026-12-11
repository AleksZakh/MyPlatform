<!-- Контент для третьей вкладки -->
<template>
  <UTabs
    :items="items"
    orientation="vertical"
    class="vertical-tabs  absolute left-0 right-0 bottom-0 top-0"
    color="info"
    variant="link"
    :ui="{
      list: 'flex items-center justify-start overflow-y-auto min-h-0',
      label: 'text-balance font-normal text-base',
      trigger: 'flex items-center px-3 py-4 max-w-27 flex-col',
      content: 'relative p-2 bg-white rounded-xl border border-gray-200 shadow-sm h-full',
      indicator: 'absolute transition-all duration-300',
      leadingIcon: 'w-5 h-5 size-10',                  // иконка внутри триггера
    }"
  >
    <!-- Слот для вкладки "ПЛП" -->
    <template #plp>
      <ResourceGate resource="lab.plps"><LabPlpForm /></ResourceGate>
    </template>

    <!-- Слот для вкладки "Материалы" -->
    <template #materials>
      <ResourceGate resource="lab.materials"><LabMaterialsForm /></ResourceGate>
    </template>

    <!-- Слот для вкладки "Производители" -->
    <template #manufacturers>
      <ResourceGate resource="lab.manufacturers"><LabManufacturersForm /></ResourceGate>
    </template>

    <!-- Слот для вкладки "Объекты" -->
    <template #objects>
      <ResourceGate resource="lab.test-objects"><LabObjectsForm /></ResourceGate>
    </template>
    <template #rrdDictionaries>
      <ResourceGate resource="lab.reviewed-documents.dictionaries"><RrdDictionaries /></ResourceGate>
    </template>
  </UTabs>
</template>

<script setup lang="ts">
import RrdDictionaries from "~/components/lab/reviewed-documents/Dictionaries.vue";
import ResourceGate from "~/components/access/ResourceGate.vue";
const items = [
  {
    label: 'ПЛП',
    icon: 'lucide:truck',
    slot: 'plp'  // ← имя слота
  },
  {
    label: 'Материалы',
    icon: 'streamline-freehand-color:module-building-blocks',
    slot: 'materials'  // ← имя слота
  },
  {
    label: 'Производители',
    icon: 'streamline-ultimate:factory-building-1',
    slot: 'manufacturers'
  },
  {
    label: 'Объекты',
    icon: 'streamline-freehand-color:worldwide-web-location-pin',
    slot: 'objects'  // ← имя слота
  },
  { label: 'Справочники РРД', icon: 'lucide:book-open', slot: 'rrdDictionaries' }
];
</script>

<style scoped>
/* Для табов только в этом компоненте */
.vertical-tabs .tab-trigger {
    writing-mode: vertical-rl;
    transform: rotate(180deg);
}
</style>

