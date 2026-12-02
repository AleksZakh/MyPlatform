<script setup lang="ts">
import ShareButton from '~/components/common/ShareButton.vue';
import type { LibraryBook } from "../../../shared/types/library";
import { libraryAssetUrl } from "../../composables/useLibrary";
defineProps<{ book: LibraryBook; canManage: boolean }>();
defineEmits<{
  edit: [book: LibraryBook];
  remove: [book: LibraryBook];
  restore: [book: LibraryBook];
}>();
</script>
<template>
  <article class="library-card space-book-card space-glass-surface">
    <!-- SPACE_LIBRARY_BOOK_V1 -->
    <a
      :href="libraryAssetUrl(book.pdfId)"
      target="_blank"
      rel="noopener"
      :title="`Открыть: ${book.title}`"
      class="library-cover"
    >
      <img
        v-if="book.coverId"
        :src="libraryAssetUrl(book.coverId)"
        :alt="book.title"
        loading="lazy"
      />
      <span v-else class="library-placeholder"
        ><Icon name="lucide:book-open" /><span>{{ book.title }}</span></span
      >
    </a>
    <a
      :href="libraryAssetUrl(book.pdfId)"
      target="_blank"
      rel="noopener"
      class="library-title"
      :title="[book.title, book.author, book.note].filter(Boolean).join(' — ')"
      >{{ book.title }}</a
    >
    <small class="space-book-author" :title="book.author">{{ book.author || "Автор не указан" }}</small>
    <small class="space-book-series" :title="[book.series, book.issue].filter(Boolean).join(' · ')">{{ [book.series, book.issue].filter(Boolean).join(' · ') }}</small>
    <div class="space-book-footer">
      <div class="space-book-meta"><span :title="book.year">{{ book.year || 'Год не указан' }}</span><span>PDF</span></div>
      <div class="library-card-actions"><ShareButton v-if="!book.deletedAt&&book.pdfId" kind="library-pdf" :id="book.pdfId" icon-only/>
      <a
        :href="libraryAssetUrl(book.pdfId, true)"
        title="Скачать PDF"
        aria-label="Скачать PDF"
        ><Icon name="lucide:download"
      /></a>
      <template v-if="canManage"
        ><button
          v-if="!book.deletedAt"
          title="Редактировать"
          aria-label="Редактировать книгу"
          @click="$emit('edit', book)"
        >
          <Icon name="lucide:pencil" /></button
        ><button
          v-if="!book.deletedAt"
          title="В корзину"
          aria-label="Переместить книгу в корзину"
          @click="$emit('remove', book)"
        >
          <Icon name="lucide:square-x" /></button
        ><button v-else title="Восстановить" @click="$emit('restore', book)">
          <Icon name="lucide:undo-2" /></button
      ></template>
      </div>
    </div>
  </article>
</template>
