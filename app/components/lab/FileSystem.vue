<template>
  <ResourceGate resource="lab.sampling-tests"><LabExcelCompare /></ResourceGate>
</template>
<script setup lang="ts">
import ResourceGate from '~/components/access/ResourceGate.vue'
import LabExcelCompare from './ExcelCompare.vue'
</script>
