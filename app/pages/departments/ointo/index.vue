<script setup lang="ts">
import { OINTO_PATH, OINTO_TITLE, OINTO_SECTIONS, ointoSection } from '~~/shared/ointo';
import ResourceGate from '~/components/access/ResourceGate.vue';
import DictionaryWorkspace from '~/components/ointo/DictionaryWorkspace.vue';
import { ref } from 'vue';
import IssueWorkspace from '~/components/ointo/IssueWorkspace.vue';
import ReceiptWorkspace from '~/components/ointo/ReceiptWorkspace.vue';
import ScheduleWorkspace from '~/components/ointo/ScheduleWorkspace.vue';
import RegistryWorkspace from '~/components/ointo/RegistryWorkspace.vue';
import { OINTO_REGISTRY_RESOURCE } from '~~/shared/ointo-registry';
import { OINTO_DICTIONARIES_RESOURCE } from '~~/shared/ointo-dictionaries';

const schedules=ref<InstanceType<typeof ScheduleWorkspace>|null>(null);
const route = useRoute();
const activeSection = computed(() => ointoSection(route.query.module));
useHead({ title: `${OINTO_TITLE} — Space` });
</script>

<template>
  <section class="work-root upts-root ointo-root">
    <header class="upts-topbar">
      <nav class="upts-module-links" :aria-label="`Разделы: ${OINTO_TITLE}`">
        <NuxtLink to="/" class="upts-home" aria-label="На главную Space" title="На главную Space">
          <Icon name="lucide:arrow-left" />
        </NuxtLink>
        <NuxtLink
          v-for="section in OINTO_SECTIONS"
          :key="section.key"
          :to="{ path: OINTO_PATH, query: { module: section.key } }"
          :aria-current="activeSection === section.key ? 'page' : undefined"
          :aria-label="section.label"
        >
          <Icon :name="section.icon" /><span>{{ section.label }}</span>
        </NuxtLink>
      </nav>
      <div class="upts-module-tools work-actions">
        <button v-if="activeSection==='metrology'" type="button" class="work-primary" :disabled="!schedules?.canExport" title="Выгрузить все отфильтрованные строки" @click="schedules?.download()">
          <Icon name="vscode-icons:file-type-excel2" size="20" /> {{ schedules?.exporting?'Подготовка…':'В Excel' }}
        </button>
        <span v-else-if="activeSection!=='receipt' && activeSection!=='issue'" class="ointo-export-wrap" title="Экспорт в Excel будет доступен после реализации реестров">
          <button type="button" disabled aria-label="Экспорт в Excel" class="ointo-export">
            <Icon name="streamline-freehand-color:database-hand" size="24" />
            <Icon name="material-symbols:line-end-arrow-notch" />
            <Icon name="vscode-icons:file-type-excel2" size="24" />
          </button>
        </span>
      </div>
    </header>
    <div class="upts-main ointo-content" :class="{ 'ointo-dictionaries-content': activeSection === 'dictionaries' || activeSection === 'registry' }">
      <ResourceGate v-if="activeSection==='metrology'" :resource="OINTO_REGISTRY_RESOURCE">
        <ScheduleWorkspace ref="schedules" />
      </ResourceGate>
      <ResourceGate v-else-if="activeSection==='receipt'" :resource="OINTO_REGISTRY_RESOURCE">
        <ReceiptWorkspace />
      </ResourceGate>
      <ResourceGate v-else-if="activeSection==='issue'" :resource="OINTO_REGISTRY_RESOURCE">
        <IssueWorkspace />
      </ResourceGate>
      <header v-else class="upts-heading"><h1>{{ OINTO_TITLE }}</h1></header>
      <ResourceGate v-if="activeSection === 'registry'" :resource="OINTO_REGISTRY_RESOURCE">
        <RegistryWorkspace />
      </ResourceGate>
      <ResourceGate v-if="activeSection === 'dictionaries'" :resource="OINTO_DICTIONARIES_RESOURCE">
        <DictionaryWorkspace />
      </ResourceGate>
    </div>
  </section>
</template>

<!-- Reuse the actual workspace styles of UPTS; no copied palette or global overrides. -->
<style src="~/assets/css/work.css"></style>
<style src="~/assets/css/upts.css"></style>
<style scoped>
.ointo-root {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
}
.ointo-root .upts-topbar { flex: none; }
.ointo-content { flex: 1 1 auto; min-height: 0; overflow: auto; }
.ointo-export-wrap { display: inline-flex; }
.ointo-root .ointo-export {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 6px 10px;
  border: 1px solid #aebdcc;
  border-radius: 4px;
  background: transparent;
  color: var(--upts-nav-text);
  font: inherit;
  cursor: not-allowed;
  opacity: .65;
}
.ointo-export:disabled { pointer-events: none; }
:global(html[data-space-contrast="high"] .ointo-root .upts-topbar) {
  --upts-nav-bg: #fff;
  --upts-nav-text: #111827;
  --upts-nav-muted: #334155;
  --upts-nav-line: #475569;
  --upts-nav-accent: #1d4ed8;
}
:global(html[data-space-contrast="high"] .ointo-root .ointo-export) {
  border-color: #475569;
  opacity: 1;
}
@media (max-width: 1100px) {
  .ointo-root .upts-module-tools { margin-left: auto; }
}
</style>

<style scoped>
.ointo-dictionaries-content { display:flex; flex-direction:column; overflow:hidden; }
.ointo-dictionaries-content > .upts-heading { flex:none; }
</style>
