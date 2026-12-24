<!-- Адаптация окна настройки столбцов РВК для РРД. -->

<template>
  <UModal
    :open="true" :close="false" :dismissible="!saving" title="Настройка таблицы" @update:open="v=>{if(!v&&!saving)emit('close')}"
    class="custom-modal"
    :ui="{ content: 'space-lab-dialog space-lab-columns space-lab-table-modal h-fit max-h-[94dvh] flex flex-col',body:'min-h-0 overflow-auto w-full',header:'shrink-0',footer:'shrink-0' }"
  >
    <template #header>
      <div class="flex items-center gap-3">
        <div class="text-2xl text-blue-500">
          <Icon
            name="streamline-freehand-color:content-browser-edit"
            size="28"
          />
        </div>

        <div>
          <h3 class="text-lg font-semibold text-gray-900 dark:text-white">
            Настройка таблицы
          </h3>

          <p class="text-sm text-gray-500 dark:text-gray-400">
            Настройка отображаемых колонок
          </p>
        </div>
      </div>
    </template>


    <template #body>
      <div class="relative p-2 w-full min-w-0">
        <p v-if="error" class="text-red-600" role="alert">{{error}}</p>
        <fieldset
          :disabled="saving" class="border-2 border-gray-200 px-2 rounded-md bg-white/80"
        >
          <legend
            class="text-xl font-normal px-2 flex items-center gap-2 bg-transparent"
          >
            <span>
              <Icon
                name="streamline-freehand-color:tablet-application"
                size="24"
              />
              Отображаемые колонки
            </span>

            <span class="text-xs text-gray-400 font-light">
              (выберите необходимые)
            </span>
          </legend>


          <div
            class="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-3 p-2"
          >
            <div
              class="flex gap-2 md:col-span-2 mb-2"
            >
              <UButton
                size="sm"
                variant="outline"
                color="neutral"
                @click="selectAllColumns"
              >
                Выбрать все
              </UButton>

              <UButton
                size="sm"
                variant="outline"
                color="neutral"
                @click="deselectAllColumns"
              >
                Снять все
              </UButton>

              <UButton
                size="sm"
                variant="outline"
                color="error"
                @click="resetToDefault"
              >
                Сбросить
              </UButton>
            </div>


            <div
              v-for="column in columns"
              :key="column.id"
              class="flex flex-col"
            >
              <label
                class="flex items-center gap-2 px-2 py-1 hover:bg-gray-50 rounded-md cursor-pointer transition"
              >
                <input
                  v-model="tempVisibleColumns"
                  type="checkbox"
                  :value="column.id"
                  class="w-4 h-4 text-blue-600 focus:ring-blue-500"
                >

                <span class="text-md text-gray-700">
                  {{ column.label }}
                </span>
              </label>
            </div>


            <div
              class="md:col-span-2 mt-2 text-sm text-gray-500"
            >
              Выбрано:
              <span class="font-semibold">
                {{ tempVisibleColumns.length }}
              </span>
              из
              <span class="font-semibold">
                {{ columns.length }}
              </span>
              колонок
            </div>
          </div>
        </fieldset>


        <div
          class="text-xs text-gray-400 px-2 mt-2 flex justify-between"
        >
          <span>
            Всего доступно колонок:
            {{ columns.length }}
          </span>

          <span>
            Выбрано для отображения:
            {{ tempVisibleColumns.length }}
          </span>
        </div>
      </div>
    </template>


    <template #footer>
      <div
        class="flex w-full gap-4 justify-end pt-2"
      >
        <UButton
          type="button"
          variant="outline"
          color="neutral"
          :disabled="saving" label="Отмена"
          @click="emit('close')"
        />

        <UButton
          type="button"
          variant="outline"
          color="neutral"
          :loading="saving"
          :disabled="saving || !tempVisibleColumns.length" @click="handleSave"
        >
          <Icon
            name="streamline-freehand-color:floppy-disk"
          />
          <span>Сохранить</span>
        </UButton>
      </div>
    </template>
  </UModal>
</template>


<script setup lang="ts">
import {useReviewFeedback} from './reviewFeedback'
const {notify}=useReviewFeedback()
import {registryColumns,type RegistryLayout,type RegistryColumnKey} from '~~/shared/lab-reviewed-documents/registry'
const props=defineProps<{layout:RegistryLayout;labels:Record<RegistryColumnKey,string>;saving:boolean;error:string}>()
const emit=defineEmits<{close:[];save:[layout:RegistryLayout]}>()
const columns=props.layout.map(c=>({id:c.key,label:props.labels[c.key]}))
const tempVisibleColumns=ref<RegistryColumnKey[]>(props.layout.filter(c=>c.visible).map(c=>c.key))
const reset=ref(false)
function selectAllColumns(){notify('Выбраны все столбцы','','info');tempVisibleColumns.value=columns.map(c=>c.id)}
function deselectAllColumns(){notify('Выбор столбцов снят','','info');tempVisibleColumns.value=[]}
function resetToDefault(){reset.value=true;selectAllColumns()}
function handleSave(){
  const entries=reset.value?registryColumns.filter(c=>columns.some(k=>k.id===c.key)):props.layout
  emit('save',entries.map(c=>({key:c.key,width:c.width,visible:tempVisibleColumns.value.includes(c.key)})))
}

</script>
<style scoped>
legend {
  background: transparent !important;
}

fieldset {
  transition: all 0.2s ease;
}

fieldset:hover {
  border-color: var(--space-line, #94a3b8);
}

input[type='checkbox'] {
  accent-color: #3b82f6;
  cursor: pointer;
}

label {
  cursor: pointer;
  user-select: none;
}

label:hover {
  background-color: var(--space-panel, #f9fafb);
}
</style>
