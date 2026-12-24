<template>
  <UModal :open="true" :dismissible="!busy" :close="false" title="Экспорт реестра рассмотренной документации" @update:open="v=>{if(!v&&!busy)emit('close')}" :ui="{ content: 'space-lab-dialog space-lab-export w-full sm:max-w-2xl bg-gray-50' }">
    <template #header>
      <div class="flex w-full items-center justify-between gap-3">
        <div class="flex gap-3 items-center">

          <Icon name="vscode-icons:file-type-excel2" size="24"/>
          <div>
            <h2 class="font-semibold">Экспорт реестра рассмотренной документации</h2>
            <p class="text-xs text-gray-500">Excel · XLSX</p>
          </div>
        </div>
        <UButton icon="i-lucide-x" variant="ghost" color="neutral" aria-label="Закрыть" :disabled="busy" @click="emit('close')" />
      </div>
    </template>
    <template #body>
      <div class="w-full text-sm p-2 space-y-3">
        <p class="rounded border border-blue-100 bg-blue-50 p-3">
          Выгружаются все записи, соответствующие фильтру. Быстрый поиск, текущая страница и выделение строк не учитываются.
        </p>
        <div v-if="error" role="alert" class="rounded bg-red-50 p-3 text-red-700">{{error}}</div>
        <fieldset :disabled="busy" class="rounded border bg-white p-3">
            <legend class="px-2 font-medium">Столбцы Excel</legend>
            <label class="mr-4 inline-flex items-center gap-2"><input v-model="columnMode" type="radio" value="visible" />Как в таблице</label>
            <label class="inline-flex items-center gap-2"><input v-model="columnMode" type="radio" value="all" />Все поля реестра</label>
          </fieldset>
        <p v-if="!quick" class="py-2">Записей по фильтру: {{count}}</p>
        <p v-else class="py-2">Для ограничения выгрузки используйте «Настройку фильтра».</p>
        <UButton :loading="busy" :disabled="busy" @click="emit('export',columnMode)">Подготовить выгрузку</UButton>
      </div>
    </template>
    <template #footer>
      <div class="flex w-full justify-end"><UButton color="neutral" variant="outline" :disabled="busy" @click="emit('close')">Закрыть</UButton></div>
    </template>
  </UModal>
</template>
<script setup lang="ts">
defineProps<{busy:boolean;error:string;count:number;quick:boolean}>()
const emit=defineEmits<{close:[];export:[mode:'all'|'visible']}>()
const columnMode=ref<'all'|'visible'>('visible')
</script>
