<script setup lang="ts">
import type { LibraryBook } from "../../../shared/types/library";
import { libraryAssetUrl } from "../../composables/useLibrary";
import "../../assets/css/library.css";
import "../../assets/css/library-video.css";
useHead({ title: "Библиотека — Space" });
const route = useRoute();
const { user } = useUserSession();
const selectionReady = ref(false);
const preferenceKey = () => user.value?.id ? `space:library:selection:${user.value.id}` : null;
function restoreSelection() {
  let saved: { category?: number; type?: string } = {};
  try { const key = preferenceKey(); if (key) saved = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch { /* Storage can be unavailable. */ }
  const requested = route.query.category === undefined ? saved.category : Number(route.query.category);
  category.value = categories.value.some(c => c.id === requested) ? Number(requested) : null;
  materialType.value = (route.query.type ?? saved.type) === 'video' ? 'video' : 'document';
  selectionReady.value = true;
}
const lib = useLibrary({ beforeInitialLoad: restoreSelection });
const {
  categories,
  canManage,
  books,
  total,
  page,
  query,
  category,
  trash,
  loading,
  error,
} = lib;
const materialType = ref(route.query.type === "video" ? "video" : "document");
const toolsOpen = ref(false);
const toolsRoot = ref<HTMLElement | null>(null);
const toolsToggle = ref<HTMLButtonElement | null>(null);
function closeTools(event: KeyboardEvent) {
  if (event.key === 'Escape' && toolsOpen.value) { toolsOpen.value = false; toolsToggle.value?.focus(); }
}
function outsideTools(event: PointerEvent) {
  if (toolsOpen.value && !toolsRoot.value?.contains(event.target as Node)) toolsOpen.value = false;
}
onMounted(() => document.addEventListener('pointerdown', outsideTools));
onBeforeUnmount(() => document.removeEventListener('pointerdown', outsideTools));
watch([category, materialType, selectionReady], () => {
  if (!selectionReady.value) return;
  try { const key = preferenceKey(); if (key) localStorage.setItem(key, JSON.stringify({ category: category.value, type: materialType.value })); } catch { /* Optional local preference. */ }
});
const videoPanel = ref<{ add: () => void; refresh: () => Promise<void> } | null>(null);
const selected = ref<LibraryBook | null>(null);
const editor = ref(false);
const catalogEditor = ref(false);
const seriesEditor = ref(false);
const removing = ref<LibraryBook | null>(null);
const busy = ref(false);
const group = ref(false);
const mainId = computed(() => {
  const c = categories.value.find((c) => c.id === category.value);
  return c?.parentId || c?.id || null;
});
const children = computed(() =>
  mainId.value ? categories.value.filter((c) => c.parentId === mainId.value) : [],
);
const groups = computed(() => {
  if (!group.value) return [{ name: "", books: books.value }];
  const map = new Map<string, LibraryBook[]>();
  for (const b of books.value) {
    const key = [b.series || "Книги", b.year || "Год не указан"].join(" · ");
    map.set(key, [...(map.get(key) || []), b]);
  }
  return Array.from(map, ([name, books]) => ({ name, books }));
});
if (route.query.category && Number.isSafeInteger(Number(route.query.category)))
  category.value = Number(route.query.category);
watch(
  () => route.query.category,
  (v) => lib.select(v ? Number(v) : null),
);
function edit(book: LibraryBook | null) {
  selected.value = book;
  editor.value = true;
}
async function saved() {
  editor.value = false;
  await lib.refresh();
}
async function trashAction(book: LibraryBook, restore = false) {
  busy.value = true;
  try {
    await lib.write(
      `/api/library/books/${book.id}${restore ? "/restore" : ""}`,
      restore ? "POST" : "DELETE",
      { version: book.version },
    );
    removing.value = null;
    await lib.refresh();
  } catch (e) {
    error.value = lib.message(e);
  } finally {
    busy.value = false;
  }
}
function switchTrash() {
  trash.value = !trash.value;
  page.value = 1;
  void lib.load();
}
</script>
<template>
  <main class="space-library space-library-ergonomic">
    <!-- SPACE_LIBRARY_ERGONOMICS_V1 -->
    <div ref="toolsRoot" class="library-header-shell" @keydown="closeTools">
    <header class="library-heading space-glass-surface space-glass-blur">
      <div>
        <h1>Электронная библиотека</h1>
        <p>Дорожно-транспортное строительство</p>
      </div>
      <form
        class="library-search"
        @submit.prevent="
          page = 1;
          lib.load();
        "
      >
        <input
          v-model="query"
          aria-label="Поиск по библиотеке"
          placeholder="Название, автор, год, ключевые слова…"
        /><button type="submit" aria-label="Найти">
          <Icon name="lucide:search" />
        </button>
      </form>
      <button ref="toolsToggle" v-if="canManage" type="button" class="library-tools-toggle"
        :aria-expanded="toolsOpen" aria-controls="library-tools"
        :aria-label="toolsOpen ? 'Скрыть управление библиотекой' : 'Управление библиотекой'"
        :title="toolsOpen ? 'Скрыть управление' : 'Управление библиотекой'"
        @click="toolsOpen = !toolsOpen">
        <Icon name="lucide:sliders-horizontal" />
      </button>
    </header>
    <Transition name="library-tools">
      <div v-if="canManage && toolsOpen" id="library-tools" class="library-toolbar library-tools-panel"
        role="region" aria-label="Управление библиотекой">
        <button v-if="materialType === 'document'" @click="edit(null)">+ Добавить книгу</button>
        <button v-if="materialType === 'video' && !trash" @click="videoPanel?.add()">+ Добавить видео</button>
        <button @click="catalogEditor = true">Разделы и иконки</button>
        <button v-if="materialType === 'document'" @click="seriesEditor = true">Импорт журналов</button>
        <NuxtLink v-if="materialType === 'video'" to="/library/video-settings">Лимит загрузки</NuxtLink>
        <button :aria-pressed="trash" @click="switchTrash">{{ trash ? 'Вернуться к материалам' : 'Корзина' }}</button>
      </div>
    </Transition>
    </div>
    <nav class="library-media-filter" aria-label="Тип материалов"><button v-for="t in [{key:'document',label:'Документы'},{key:'video',label:'Видео'}]" :key="t.key" :aria-pressed="materialType===t.key" @click="materialType=t.key">{{t.label}}</button></nav>
    <p v-if="error" role="alert" class="library-error">{{ error }}</p>
    <div class="library-layout">
      <section class="library-content" aria-label="Материалы">
        <nav v-if="children.length" class="library-tabs" aria-label="Подразделы">
          <button
            v-for="c in children"
            :key="c.id"
            :class="{ active: category === c.id }"
            :aria-pressed="category === c.id"
            @click="lib.select(c.id)"
          >
            <span class="space-icon-tile" aria-hidden="true"><img v-if="c.iconAssetId" :src="libraryAssetUrl(c.iconAssetId)" alt="" />
            <Icon v-else :name="c.icon || 'lucide:folder'" /></span>
            <span>{{ c.name }}</span> <small>{{ c.count }}</small>
          </button>
        </nav>
        <LibraryVideoPanel ref="videoPanel" v-if="selectionReady && materialType!=='document'" :category="category" :query="query" :trash="trash" :can-manage="canManage" :categories="categories" @changed="lib.catalog" />
        <template v-if="materialType!=='video'">
        <div class="library-results">
          <span>{{ trash ? "Корзина · " : "" }}Документы: {{ total }}</span
          ><label
            ><input v-model="group" type="checkbox" /> Группировать эту страницу
            по изданиям и годам</label
          >
        </div>
        <p v-if="loading" role="status">Загрузка…</p>
        <p v-else-if="!books.length" class="library-empty">
          {{
            query
              ? "По вашему запросу ничего не найдено."
              : trash
                ? "Корзина пуста."
                : "В этом разделе пока нет книг."
          }}
        </p>
        <div v-for="g in groups" :key="g.name">
          <h2 v-if="g.name" class="library-group-title">{{ g.name }}</h2>
          <div class="library-books library-book-grid">
            <LibraryBookCard
              v-for="book in g.books"
              :key="book.id"
              :book="book"
              :can-manage="canManage"
              @edit="edit"
              @remove="removing = $event"
              @restore="trashAction($event, true)"
            />
          </div>
        </div>
        <nav v-if="total > 48" class="library-pagination" aria-label="Страницы">
          <button
            :disabled="page === 1 || loading"
            @click="
              page--;
              lib.load();
            "
          >
            Назад</button
          ><span>{{ page }} / {{ Math.ceil(total / 48) }}</span
          ><button
            :disabled="page * 48 >= total || loading"
            @click="
              page++;
              lib.load();
            "
          >
            Далее
          </button>
        </nav>
        </template>
      </section>
      <aside class="library-sections" aria-label="Разделы библиотеки">
        <button
          v-for="c in categories.filter((c) => !c.parentId)"
          :key="c.id"
          :class="{ active: mainId === c.id }"
          :aria-pressed="mainId === c.id"
          @click="lib.select(c.id)"
        >
          <span class="space-icon-tile" aria-hidden="true"><img
            v-if="c.iconAssetId"
            :src="libraryAssetUrl(c.iconAssetId)"
            alt=""
          /><Icon v-else :name="c.icon" /></span><span>{{ c.name }}</span>
        </button>
      </aside>
    </div>
    <LibraryBookEditor
      v-if="canManage && editor"
      :book="selected"
      :categories="categories"
      :selected="category"
      :write="lib.write"
      :upload="lib.upload"
      @close="editor = false"
      @saved="saved"
    />
    <LibraryCatalogEditor
      v-if="canManage && catalogEditor"
      :categories="categories"
      :write="lib.write"
      :upload="lib.upload"
      @close="catalogEditor = false"
      @changed="lib.refresh"
    />
    <LibrarySeriesImport
      v-if="canManage && seriesEditor"
      :categories="categories"
      :write="lib.write"
      :upload="lib.upload"
      @close="seriesEditor = false"
      @changed="lib.refresh"
    />
    <div v-if="removing" class="library-overlay">
      <section
        class="library-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="remove-title"
      >
        <h2 id="remove-title">Переместить книгу в корзину?</h2>
        <p>
          «{{ removing.title }}» будет скрыта во всех разделах. Файлы
          сохранятся, книгу можно восстановить.
        </p>
        <p v-if="error" class="library-error">{{ error }}</p>
        <footer>
          <button :disabled="busy" @click="removing = null">Отмена</button
          ><button :disabled="busy" @click="trashAction(removing)">
            В корзину
          </button>
        </footer>
      </section>
    </div>
  </main>
</template>
