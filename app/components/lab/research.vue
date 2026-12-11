<template>
  <UTabs
    v-model="activeExtra"
    :items="items"
    orientation="vertical"
    class="vertical-tabs absolute inset-0"
    color="info"
    variant="link"
    :ui="{
      list:
        'flex items-center justify-center',
      trigger:
        'flex items-center px-4 py-8 max-w-27 flex-col',
      label:
        'text-balance font-normal text-base',
      content:
        'relative p-2 bg-white rounded-xl border border-gray-200 shadow-sm h-full min-w-0 overflow-hidden',
      indicator:
        'absolute transition-all duration-300',
      leadingIcon:
        'w-5 h-5 size-10',
    }"
  >
    <template #event_journal>
      <ResourceGate resource="lab.event-journal"><LabEventJournal /></ResourceGate>
    </template>

    <template #rrd_journal>
      <ResourceGate v-if="activeExtra === 'rrd_journal'" resource="lab.reviewed-documents.audit" view-endpoint="/api/lab/reviewed-documents/journal-open"><ReviewedJournal /></ResourceGate>
    </template>

    <template #file_system>
      <LabFileSystem />
    </template>
  </UTabs>
</template>


<script setup lang="ts">
import ResourceGate from "~/components/access/ResourceGate.vue";
import ReviewedJournal from "~/components/lab/reviewed-documents/ReviewedJournal.vue";
const activeExtra = ref('event_journal');
const items = [
  {
    label:
      'Журнал событий',

    icon:
      'streamline-freehand-color:form-edition-clipboard-write',

    slot:
      'event_journal',
    value: 'event_journal',
  },

  {
    label: 'Журнал событий РРД',
    icon: 'lucide:scroll-text',
    slot: 'rrd_journal',
    value: 'rrd_journal',
  },

  {
    label:
      'Сверка таблиц Excel',

    icon:
      'streamline-freehand-color:organization-files',

    slot:
      'file_system',
    value: 'file_system',
  },
]
</script>


<style scoped>
.vertical-tabs {
  min-width: 0;
}
</style>
