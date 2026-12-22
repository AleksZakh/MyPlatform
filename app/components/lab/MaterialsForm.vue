<template>
  <div class="p-0 absolute right-0 left-0 bottom-0 top-0">
    <!-- Основная карточка -->
    <div class="mx-auto bg-white rounded-xl shadow-lg px-4 py-2 absolute top-0 bottom-0 left-0 right-0 flex flex-col justify-start">
      <header class="flex flex-wrap items-center justify-between gap-2 mb-1 shrink-0">
      <h1 class="grow text-2xl font-bold text-gray-800">
        Материалы
      </h1>
      <HandbookExport kind="materials" />
      <UButton v-if="!formOpen" type="button" color="success" size="sm" icon="lucide:plus" :disabled="isLoading" :aria-expanded="formOpen" @click="formOpen = true">Добавить</UButton>
      </header>

      <!-- Форма добавления/редактирования -->
      <HandbookSlidePanel :open="formOpen">
      <form
        @submit.prevent="saveMaterial"
        class="bg-gray-50 rounded-lg shadow px-3 py-2 mb-1"
      >
        <div class="grid grid-cols-1 md:grid-cols-2 gap-2 w-full">
          <div class="w-full">
            <label class="block text-sm font-medium text-gray-700 mb-1">
              Название материала <span class="text-red-500">*</span>
            </label>
            <input
              v-model="currentMaterial.name"
              type="text"
              required
              class="w-full px-3 py-1 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Введите название материала"
            />
          </div>
          <!--
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-1">
                Производитель
              </label>
              <select
                v-model="currentMaterial.manufacturerId"
                class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">— Выберите производителя —</option>
                <option
                  v-for="mfr in allManufacturers"
                  :key="mfr.id"
                  :value="mfr.id"
                >
                  {{ mfr.name }}
                </option>
              </select>
            </div>
          
          -->


          <div class="min-w-0 w-full">
            <label class="block text-sm font-medium text-gray-700 mb-1">
              Примечание
            </label>
            <input
              v-model="currentMaterial.note"
              type="text"
              class="w-full px-3 py-1 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Дополнительная информация"
            />
          </div>
        </div>

        <div class="mt-2 flex gap-3">
          <button
            type="submit"
            :disabled="isLoading"
            :class="[
              'px-4 py-1 rounded-md text-white font-medium transition-colors',
              isEditing
                ? 'bg-yellow-500 hover:bg-yellow-600'
                : 'bg-green-500 hover:bg-green-600',
            ]"
          >
            {{ isEditing ? 'Обновить' : 'Добавить' }}
          </button>
          <button
            :disabled="isLoading"
            @click="cancelEdit"
            type="button"
            class="px-4 py-1 bg-gray-400 hover:bg-gray-500 text-white rounded-md font-medium transition-colors"
          >
            Отмена
          </button>
        </div>
      </form>
      </HandbookSlidePanel>

      <!-- Поиск и таблица -->
      <div class="flex flex-col justify-start flex-1 min-h-0 gap-2">
        <div class="shrink-0">
          <div class="relative">
            <input
              v-model="search"
              type="text"
              placeholder="Поиск материалов..."
              class="w-full px-4 py-1 pl-10 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <svg
              class="absolute left-3 top-2.5 h-5 w-5 text-gray-400"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 26 26"
              stroke="currentColor"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
          </div>
        </div>

        <!-- Таблица -->
        <div class="overflow-auto shadow-md rounded-lg border border-gray-200 flex-1 min-h-0">
          <!-- Индикатор загрузки -->
          <div v-if="isLoading" class="flex justify-center items-center py-8">
            <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
            <span class="ml-2 text-gray-500">Загрузка...</span>
          </div>

          <table v-else class="min-w-full divide-y divide-gray-200">
            <thead class="bg-gray-50 sticky top-0 z-10">
              <tr>
                <th
                  v-for="header in headers"
                  :key="header.key"
                  class="px-6 py-1.5 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:text-gray-700"
                  @click="sortBy(header.key)"
                >
                  <span class="flex items-center gap-1">
                    {{ header.title }}
                    <span v-if="sortKey === header.key" class="text-xs">
                      {{ sortOrder === 'asc' ? '↑' : '↓' }}
                    </span>
                  </span>
                </th>
              </tr>
            </thead>
            <tbody class="bg-white divide-y divide-gray-200">
              <tr v-if="materials.length === 0">
                <td colspan="5" class="px-6 py-1.5 text-center text-gray-500">
                  Материалы не найдены
                </td>
              </tr>
              <tr v-for="material in materials" :key="material.id">
                <td class="px-6 py-1.5 whitespace-nowrap text-sm text-gray-900 font-medium">
                  {{ material.name }}
                </td>
                <td class="px-6 py-1.5 whitespace-nowrap text-sm text-gray-600">
                  {{ material.manufacturer?.name || '—' }}
                </td>
                <td class="px-6 py-1.5 text-sm text-gray-600 max-w-xs truncate">
                  {{ material.note || '—' }}
                </td>
                <td class="px-6 py-1.5 whitespace-nowrap text-sm text-gray-500">
                  <span class="text-xs bg-gray-100 px-2 py-1 rounded">
                    {{ material._count?.receipts || 0 }} поступлений
                  </span>
                </td>
                <td class="px-6 py-1.5 whitespace-nowrap text-sm font-medium">
                  <button
                    @click="editMaterial(material)"
                    class="text-blue-600 hover:text-blue-900 mr-3 transition-colors"
                    title="Редактировать"
                  >
                    <svg
                      class="w-5 h-5 inline"
                      xmlns="http://www.w3.org/2000/svg"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                      />
                    </svg>
                  </button>
                  <button
                    @click="deleteMaterial(material.id)"
                    :disabled="!canDelete || isLoading"
                    class="text-red-600 hover:text-red-900 transition-colors"
                    title="Удалить"
                  >
                    <svg
                      class="w-5 h-5 inline"
                      xmlns="http://www.w3.org/2000/svg"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                      />
                    </svg>
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Пагинация -->
        <div class="flex flex-wrap justify-between gap-3 items-center shrink-0">
          <div class="text-sm text-gray-700">
            Показано с {{ totalCount ? (currentPage - 1) * pageSize + 1 : 0 }} по
            {{ Math.min(currentPage * pageSize, totalCount) }}
            из {{ totalCount }} записей
          </div>
          <div class="flex flex-wrap gap-2 items-center">
            <label class="flex items-center gap-2 text-sm text-gray-700">
              На странице:
              <select v-model.number="pageSize" class="rounded-md border border-gray-300 bg-white px-2 py-1" aria-label="Количество материалов на странице">
                <option v-for="size in [10, 25, 50]" :key="size" :value="size">{{ size }}</option>
              </select>
            </label>
            <button
              @click="previousPage"
              :disabled="currentPage === 1 || isLoading"
              :class="[
                'px-4 py-1 rounded-md transition-colors',
                currentPage === 1 || isLoading
                  ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                  : 'bg-gray-200 hover:bg-gray-300 text-gray-700',
              ]"
            >
              Назад
            </button>
            <span class="px-3 py-2 text-sm text-gray-600">
              {{ currentPage }} / {{ totalPages }}
            </span>
            <button
              @click="nextPage"
              :disabled="currentPage >= totalPages || isLoading"
              :class="[
                'px-4 py-2 rounded-md transition-colors',
                currentPage >= totalPages || isLoading
                  ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                  : 'bg-gray-200 hover:bg-gray-300 text-gray-700',
              ]"
            >
              Вперед
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import HandbookExport from './HandbookExport.vue'
import HandbookSlidePanel from './HandbookSlidePanel.vue';
import { useDeletePermission } from '~/composables/useDeletePermission';
import { requestDeletionReason, deletionErrorMessage } from '~/composables/useDeletionReason';
const { canDelete, refreshDeletePermission } = useDeletePermission('lab.materials');
import { ref, computed, reactive, onMounted, watch } from 'vue';

// ============================================
// ИСПОЛЬЗОВАНИЕ TOAST
// ============================================
const { showTost } = useAppToasts();

// ============================================
// СОСТОЯНИЕ
// ============================================

const search = ref('');
const isEditing = ref(false);
const formOpen = ref(false);
const isLoading = ref(false);

// Заголовки таблицы
const headers = [
  { key: 'name', title: 'Название материала' },
  { key: 'manufacturer', title: 'Производитель' },
  { key: 'note', title: 'Примечание' },
  { key: 'count', title: 'Поступлений' },
  { key: 'actions', title: 'Действия' },
];

// Сортировка
const sortKey = ref('name');
const sortOrder = ref('asc');

// Пагинация
const currentPage = ref(1);
const pageSize = ref(10);

// Данные с сервера
const materials = ref([]);
const totalCount = ref(0);
const allManufacturers = ref([]);

// Текущий материал для формы
const currentMaterial = reactive({
  id: null,
  name: '',
  manufacturerId: null,
  note: '',
});

// ============================================
// ВЫЧИСЛЯЕМЫЕ СВОЙСТВА
// ============================================

const totalPages = computed(() => {
  return Math.max(1, Math.ceil(totalCount.value / pageSize.value));
});

// ============================================
// МЕТОДЫ
// ============================================

// Загрузка всех производителей для выпадающего списка
async function loadManufacturers() {
  try {
    const response = await $fetch('/api/lab/manufacturer/all', {
      params: {
        sortKey: 'name',
        sortOrder: 'asc',
      },
    });
    
    if (response?.success) {
      allManufacturers.value = response.data;
    }
  } catch (error) {
    console.error('Ошибка загрузки производителей:', error);
    showTost(
      'Ошибка!',
      'Не удалось загрузить список производителей',
      'error',
      'fxemoji:warningsign',
      5000
    );
  }
}

// Загрузка материалов с сервера с пагинацией
let materialsRequest = 0;
async function loadMaterials() {
  const request = ++materialsRequest;
  isLoading.value = true;
  try {
    const response = await $fetch('/api/lab/material', {
      params: {
        page: currentPage.value,
        pageSize: pageSize.value,
        search: search.value,
        sortKey: sortKey.value,
        sortOrder: sortOrder.value,
      },
    });
    
    if (request !== materialsRequest) return;
    if (response?.success) {
      totalCount.value = response.total;
      if (currentPage.value > totalPages.value) {
        currentPage.value = totalPages.value;
        return await loadMaterials();
      }
      materials.value = response.data;
    }
  } catch (error) {
    if (request !== materialsRequest) return;
    console.error('Ошибка загрузки материалов:', error);
    showTost(
      'Ошибка!',
      'Не удалось загрузить данные',
      'error',
      'fxemoji:warningsign',
      5000
    );
  } finally {
    if (request === materialsRequest) isLoading.value = false;
  }
}

// Сортировка
const sortBy = (key) => {
  if (sortKey.value === key) {
    sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc';
  } else {
    sortKey.value = key;
    sortOrder.value = 'asc';
  }
  currentPage.value = 1;
  loadMaterials();
};

// Пагинация
const previousPage = () => {
  if (currentPage.value > 1) {
    currentPage.value--;
    loadMaterials();
  }
};

const nextPage = () => {
  if (currentPage.value < totalPages.value) {
    currentPage.value++;
    loadMaterials();
  }
};

// Сохранение материала
const saveMaterial = async () => {
  if (!currentMaterial.name?.trim()) {
    showTost(
      'Предупреждение!',
      'Название материала обязательно для заполнения',
      'warning',
      'fxemoji:warningsign',
      5000
    );
    return;
  }

  isLoading.value = true;
  try {
    const url = currentMaterial.id 
      ? `/api/lab/material/${currentMaterial.id}` 
      : '/api/lab/material';
    
    const method = currentMaterial.id ? 'put' : 'post';
    
    const response = await $fetch(url, {
      method,
      body: {
        name: currentMaterial.name.trim(),
        manufacturerId: currentMaterial.manufacturerId || null,
        note: currentMaterial.note || null,
      },
    });

    if (response?.success) {
      showTost(
        'Успех!',
        currentMaterial.id ? 'Материал обновлен' : 'Материал добавлен',
        'success',
        'streamline-freehand-color:form-validation-check-double',
        3000
      );
      await loadMaterials();
      resetForm();
    }
  } catch (error) {
    console.error('Ошибка сохранения материала:', error);
    showTost(
      'Ошибка!',
      `Не удалось сохранить материал. ${error.message || ''}`,
      'error',
      'fxemoji:warningsign',
      5000
    );
  } finally {
    isLoading.value = false;
  }
};

// Редактирование материала
const editMaterial = (material) => {
  Object.assign(currentMaterial, {
    id: material.id,
    name: material.name,
    manufacturerId: material.manufacturerId || null,
    note: material.note || '',
  });
  isEditing.value = true;
  formOpen.value = true;
};

// Удаление материала
const deleteMaterial = async (id) => {
  if (isLoading.value || !await refreshDeletePermission()) return;
  const material = materials.value.find(m => m.id === id);
  if (material?._count?.receipts > 0) {
    showTost(
      'Невозможно удалить!',
      `Материал используется в ${material._count.receipts} поступлениях`,
      'warning',
      'fxemoji:warningsign',
      5000
    );
    return;
  }

  const reason = requestDeletionReason(material?.name || `Запись №${id}`);
  if (reason === null) return;

  isLoading.value = true;
  try {
    const response = await $fetch(`/api/lab/material/${id}`, {
      method: 'delete',
      body: { reason },
    });

    if (response?.success) {
      showTost(
        'Успех!',
        'Материал удален',
        'success',
        'streamline-freehand-color:form-validation-check-double',
        3000
      );
      await loadMaterials();
    }
  } catch (error) {
    console.error('Ошибка удаления материала:', error);
    showTost(
      'Ошибка!',
      deletionErrorMessage(error),
      'error',
      'fxemoji:warningsign',
      5000
    );
  } finally {
    isLoading.value = false;
  }
};

// Сброс формы
const resetForm = () => {
  Object.assign(currentMaterial, {
    id: null,
    name: '',
    manufacturerId: null,
    note: '',
  });
  isEditing.value = false;
  formOpen.value = false;
};

const cancelEdit = resetForm;

// ============================================
// ЖИЗНЕННЫЙ ЦИКЛ
// ============================================

onMounted(() => {
  loadManufacturers();
  loadMaterials();
});

// Следим за изменением поиска
watch(search, () => {
  currentPage.value = 1;
  loadMaterials();
});

// Следим за изменением размера страницы
watch(pageSize, () => {
  currentPage.value = 1;
  loadMaterials();
});

// ============================================
// ЭКСПОРТЫ ДЛЯ ТЕСТИРОВАНИЯ (опционально)
// ============================================
defineExpose({
  loadMaterials,
  resetForm,
});
</script>

<style scoped>
.sticky {
  position: sticky;
}
.top-0 {
  top: 0;
}
.z-10 {
  z-index: 10;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.animate-spin {
  animation: spin 1s linear infinite;
}
</style>