<template>
  <div class="p-0 absolute right-0 left-0 bottom-0 top-0">
    <!-- Основная карточка -->
    <div class="mx-auto bg-white rounded-xl shadow-lg px-4 py-2 absolute top-0 bottom-0 left-0 right-0 flex flex-col justify-start">
      <header class="flex flex-wrap items-center justify-between gap-2 mb-1 shrink-0">
      <h1 class="grow text-2xl font-bold text-gray-800">
        ПЛП (передвижные лабораторные посты)
      </h1>
      <HandbookExport kind="plp" />
      <UButton v-if="!formOpen" type="button" color="success" size="sm" icon="lucide:plus" :disabled="isLoading" :aria-expanded="formOpen" @click="formOpen = true">Добавить</UButton>
      </header>

      <!-- Форма добавления/редактирования -->
      <HandbookSlidePanel :open="formOpen">
      <form
        @submit.prevent="savePlp"
        class="bg-gray-50 rounded-lg shadow px-3 py-2 mb-1"
      >
        <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">
              Название ПЛП <span class="text-red-500">*</span>
            </label>
            <input
              v-model="currentPlp.name"
              type="text"
              required
              class="w-full px-3 py-1 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Введите название ПЛП"
            />
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">
              Примечание
            </label>
            <input
              v-model="currentPlp.note"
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
      <div class="flex flex-col justify-start relative flex-1 min-h-0">
        <div class="mb-1 absolute top-0 left-0 right-0">
          <div class="relative">
            <input
              v-model="search"
              type="text"
              placeholder="Поиск ПЛП..."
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
        <div class="overflow-x-auto shadow-md rounded-lg border border-gray-200 overflow-y-auto absolute top-11 bottom-13 left-0 right-0">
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
              <tr v-if="plps.length === 0">
                <td colspan="4" class="px-6 py-4 text-center text-gray-500">
                  ПЛП не найдены
                </td>
              </tr>
              <tr v-for="plp in plps" :key="plp.id">
                <td class="px-6 py-1.5 whitespace-nowrap text-sm text-gray-900 font-medium">
                  {{ plp.name }}
                </td>
                <td class="px-6 py-1.5 text-sm text-gray-600 max-w-xs truncate">
                  {{ plp.note || '—' }}
                </td>
                <td class="px-6 py-1.5 whitespace-nowrap text-sm text-gray-500">
                  <span class="text-xs bg-gray-100 px-2 py-1 rounded">
                    {{ plp._count?.samplingTests || 0 }} актов
                  </span>
                </td>
                <td class="px-6 py-1.5 whitespace-nowrap text-sm font-medium">
                  <button
                    @click="editPlp(plp)"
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
                    @click="deletePlp(plp.id)"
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
        <div class="mt-4 flex justify-between gap-3 items-center absolute bottom-0 left-0 right-0">
          <div class="text-sm text-gray-700">
            Показано с {{ (currentPage - 1) * pageSize + 1 }} по
            {{ Math.min(currentPage * pageSize, totalCount) }}
            из {{ totalCount }} записей
          </div>
          <div class="flex gap-2 items-center">
            <button
              @click="previousPage"
              :disabled="currentPage === 1 || isLoading"
              :class="[
                'px-4 py-2 rounded-md transition-colors',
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
  { key: 'name', title: 'Название ПЛП' },
  { key: 'note', title: 'Примечание' },
  { key: 'count', title: 'Актов отбора' },
  { key: 'actions', title: 'Действия' },
];

// Сортировка
const sortKey = ref('name');
const sortOrder = ref('asc');

// Пагинация
const currentPage = ref(1);
const pageSize = ref(10);

// Данные с сервера
const plps = ref([]);
const totalCount = ref(0);

// Текущий ПЛП для формы
const currentPlp = reactive({
  id: null,
  name: '',
  note: '',
});

// ============================================
// ВЫЧИСЛЯЕМЫЕ СВОЙСТВА
// ============================================

const totalPages = computed(() => {
  return Math.ceil(totalCount.value / pageSize.value);
});

// ============================================
// МЕТОДЫ
// ============================================

// Загрузка данных с сервера с пагинацией
async function loadPlps() {
  isLoading.value = true;
  try {
    const response = await $fetch('/api/lab/plp', {
      params: {
        page: currentPage.value,
        pageSize: pageSize.value,
        search: search.value,
        sortKey: sortKey.value,
        sortOrder: sortOrder.value,
      },
    });
    
    if (response?.success) {
      plps.value = response.data;
      totalCount.value = response.total;
    }
  } catch (error) {
    console.error('Ошибка загрузки ПЛП:', error);
    showTost(
      'Ошибка!',
      'Не удалось загрузить данные',
      'error',
      'fxemoji:warningsign',
      5000
    );
  } finally {
    isLoading.value = false;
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
  loadPlps();
};

// Пагинация
const previousPage = () => {
  if (currentPage.value > 1) {
    currentPage.value--;
    loadPlps();
  }
};

const nextPage = () => {
  if (currentPage.value < totalPages.value) {
    currentPage.value++;
    loadPlps();
  }
};

// Сохранение ПЛП
const savePlp = async () => {
  if (!currentPlp.name?.trim()) {
    showTost(
      'Предупреждение!',
      'Название ПЛП обязательно для заполнения',
      'warning',
      'fxemoji:warningsign',
      5000
    );
    return;
  }

  isLoading.value = true;
  try {
    const url = currentPlp.id 
      ? `/api/lab/plp/${currentPlp.id}` 
      : '/api/lab/plp';
    
    const method = currentPlp.id ? 'put' : 'post';
    
    const response = await $fetch(url, {
      method,
      body: {
        name: currentPlp.name.trim(),
        note: currentPlp.note || null,
      },
    });

    if (response?.success) {
      showTost(
        'Успех!',
        currentPlp.id ? 'ПЛП обновлен' : 'ПЛП добавлен',
        'success',
        'streamline-freehand-color:form-validation-check-double',
        3000
      );
      await loadPlps();
      resetForm();
    }
  } catch (error) {
    console.error('Ошибка сохранения ПЛП:', error);
    showTost(
      'Ошибка!',
      `Не удалось сохранить ПЛП. ${error.message || ''}`,
      'error',
      'fxemoji:warningsign',
      5000
    );
  } finally {
    isLoading.value = false;
  }
};

// Редактирование ПЛП
const editPlp = (plp) => {
  Object.assign(currentPlp, {
    id: plp.id,
    name: plp.name,
    note: plp.note || '',
  });
  isEditing.value = true;
  formOpen.value = true;
};

// Удаление ПЛП
const deletePlp = async (id) => {
  // Проверка, есть ли связанные акты
  const plp = plps.value.find(p => p.id === id);
  if (plp?._count?.samplingTests > 0) {
    showTost(
      'Невозможно удалить!',
      `ПЛП используется в ${plp._count.samplingTests} актах отбора проб`,
      'warning',
      'fxemoji:warningsign',
      5000
    );
    return;
  }

  if (!confirm('Вы уверены, что хотите удалить этот ПЛП?')) return;

  isLoading.value = true;
  try {
    const response = await $fetch(`/api/lab/plp/${id}`, {
      method: 'delete',
    });

    if (response?.success) {
      showTost(
        'Успех!',
        'ПЛП удален',
        'success',
        'streamline-freehand-color:form-validation-check-double',
        3000
      );
      await loadPlps();
    }
  } catch (error) {
    console.error('Ошибка удаления ПЛП:', error);
    showTost(
      'Ошибка!',
      `${error.message || 'Не удалось удалить ПЛП'}`,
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
  Object.assign(currentPlp, {
    id: null,
    name: '',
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
  loadPlps();
});

// Следим за изменением поиска
watch(search, () => {
  currentPage.value = 1;
  loadPlps();
});

// Следим за изменением размера страницы
watch(pageSize, () => {
  currentPage.value = 1;
  loadPlps();
});

// ============================================
// ЭКСПОРТЫ ДЛЯ ТЕСТИРОВАНИЯ (опционально)
// ============================================
defineExpose({
  loadPlps,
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