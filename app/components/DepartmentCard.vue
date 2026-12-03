<!-- components/DepartmentCard.vue -->
<template>
  <div
    ref="homeTile"
    class="space-home-dept-slot"
    :data-expanded="homeTileExpanded ? 'true' : 'false'"
    @pointerenter="homeTileEnter"
    @pointerover="homeTileOver"
    @pointerout="homeTileOut"
    @pointerleave="homeTileLeave"
    @focusin="homeTileFocusIn"
    @focusout="homeTileFocusOut"
  >
  <UCard
    class="department-card flex flex-col h-full hover:-translate-y-1"
    :ui="{
      body: 'p-5 flex-1 department-card__body',
      header: 'p-3 department-card__header',
      footer: 'px-5 py-3 department-card__footer',
    }"
  >
    <!-- Шапка: Логотип/Иконка и Название -->
    <template #header>
      <div class="flex items-center gap-3">
        <div
          class="department-card__icon p-2 rounded-lg text-primary"
        >
          <!-- Используем встроенный в Nuxt UI компонент UIcon -->
          <UIcon :name="department.icon" class="w-6 h-6 block" />
        </div>
        <div>
          <NuxtLink
            :to="department.slug"
            :title="department.name"
            class="text-base font-semibold text-gray-900 dark:text-white hover:text-primary transition-colors line-clamp-2"
          >
            {{ department.name }}
          </NuxtLink>
          <span class="text-xs text-gray-500 dark:text-gray-400">
            {{ department.employeeCount == null ? 'Состав уточняется' : `Сотрудников: ${department.employeeCount}` }}
          </span>
        </div>
      </div>
      <button
        ref="homeTileToggle"
        type="button"
        class="space-home-dept-toggle"
        :aria-controls="homeTileLinksId"
        :aria-expanded="homeTileExpanded"
        :aria-label="`${homeTileExpanded ? 'Скрыть' : 'Показать'} быстрые ссылки: ${department.name}`"
        :title="homeTileExpanded ? 'Скрыть быстрые ссылки' : 'Показать быстрые ссылки'"
        @click.stop="homeTileToggleLinks"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
    </template>

    <!-- Тело: Быстрые ссылки -->
    <!-- Тело: Быстрые ссылки -->
    <div
      :id="homeTileLinksId"
      ref="homeTileLinks"
      class="space-home-dept-clip"
      :inert="!homeTileExpanded"
      :aria-hidden="!homeTileExpanded"
    >
      <div class="space-y-2">
        <p
          class="text-xs font-medium text-gray-400 dark:text-gray-500 uppercase tracking-wider"
        >
          Быстрые ссылки
        </p>

        <!-- Заменили h-1/2 на max-h-40 (или другую фиксированную высоту) -->
        <ul class="space-y-1.5 max-h-40 overflow-y-auto pr-1">
          <li v-for="link in department.quickLinks" :key="link.url">
            <NuxtLink
              :to="link.url"
              class="text-sm text-gray-600 dark:text-gray-300 hover:underline flex items-center gap-1"
            >
              <UIcon
                name="i-heroicons-chevron-right"
                class="w-3.5 h-3.5 text-gray-400"
              />
              {{ link.label }}
            </NuxtLink>
          </li>
        </ul>
      </div>
    </div>

    <!-- Подвал: Руководитель отдела -->
    <template #footer>
      <div class="flex items-center gap-2">
        <UAvatar
          v-if="department.manager"
          :src="department.manager.avatar"
          :alt="department.manager.name"
          size="xs"
          class="department-card__manager-avatar"
        />
        <span v-else class="department-card__manager-avatar flex items-center justify-center w-6 h-6 rounded-full text-gray-400" aria-hidden="true"><UIcon name="i-lucide-user-round" class="w-4 h-4" /></span>
        <div class="text-xs">
          <p class="text-gray-400 dark:text-gray-500">Руководитель</p>
          <p :title="department.manager?.name || 'Не указан'" class="font-medium text-gray-700 dark:text-gray-200 line-clamp-1">
            {{ department.manager?.name || 'Не указан' }}
          </p>
        </div>
      </div>
    </template>
  </UCard>
  </div>
</template>

<script setup lang="ts">
// SPACE_HOME_ERGONOMICS_V1 — the disclosure does not change the department data.
// SPACE_HOME_INTERACTION_V2 — deliberate footer hover; explicit header toggle.
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue';
const homeTile = ref<HTMLElement | null>(null);
const homeTileToggle = ref<HTMLButtonElement | null>(null);
const homeTileLinks = ref<HTMLElement | null>(null);
const homeTileLinksId = `space-dept-links-${useId()}`;
const homeTileHovered = ref(false);
const homeTileHoverOpen = ref(false);
const homeTileManual = ref(false);
const homeTileFocused = ref(false);
const homeTileDismissed = ref(false);
const homeTileExpanded = computed(() => homeTileManual.value || homeTileFocused.value || (homeTileHoverOpen.value && !homeTileDismissed.value));
const HOME_TILE_OPEN_DELAY = 220;
const HOME_TILE_CLOSE_DELAY = 100;
let homeTileOpenTimer: ReturnType<typeof setTimeout> | undefined;
let homeTileCloseTimer: ReturnType<typeof setTimeout> | undefined;
let homeTileFooterHovered = false;
let homeTileManualFromMouse = false;

function homeTileCancelOpen() {
  if (homeTileOpenTimer !== undefined) clearTimeout(homeTileOpenTimer);
  homeTileOpenTimer = undefined;
}
function homeTileCancelClose() {
  if (homeTileCloseTimer !== undefined) clearTimeout(homeTileCloseTimer);
  homeTileCloseTimer = undefined;
}
function homeTileFooterAt(target: EventTarget | null) {
  if (!(target instanceof Element)) return null;
  const footer = target.closest('.department-card__footer, [data-slot="footer"]');
  return footer && homeTile.value?.contains(footer) ? footer : null;
}
function homeTileEnter(event: PointerEvent) {
  if (event.pointerType !== 'mouse') return;
  homeTileHovered.value = true;
  homeTileDismissed.value = false;
  homeTileCancelClose();
}
function homeTileOver(event: PointerEvent) {
  if (event.pointerType !== 'mouse') return;
  const footer = homeTileFooterAt(event.target);
  if (!footer || footer === homeTileFooterAt(event.relatedTarget)) return;
  homeTileFooterHovered = true;
  homeTileCancelOpen();
  if (homeTileExpanded.value || homeTileDismissed.value) return;
  homeTileOpenTimer = setTimeout(() => {
    homeTileOpenTimer = undefined;
    if (homeTileFooterHovered && homeTileHovered.value && !homeTileDismissed.value) {
      homeTileHoverOpen.value = true;
    }
  }, HOME_TILE_OPEN_DELAY);
}
function homeTileOut(event: PointerEvent) {
  if (event.pointerType !== 'mouse') return;
  const footer = homeTileFooterAt(event.target);
  if (footer && footer !== homeTileFooterAt(event.relatedTarget)) {
    homeTileFooterHovered = false;
    homeTileCancelOpen();
  }
}
function homeTileLeave(event: PointerEvent) {
  if (event.pointerType !== 'mouse') return;
  homeTileHovered.value = false;
  homeTileFooterHovered = false;
  homeTileCancelOpen();
  homeTileCancelClose();
  // Keep links available while the keyboard focus is within them.
  homeTileCloseTimer = setTimeout(() => {
    homeTileCloseTimer = undefined;
    if (homeTileHovered.value) return;
    homeTileHoverOpen.value = false;
    homeTileDismissed.value = false;
    if (homeTileManualFromMouse || !homeTile.value?.contains(document.activeElement)) {
      homeTileManual.value = false;
    }
  }, HOME_TILE_CLOSE_DELAY);
}
function homeTileFocusIn(event: FocusEvent) {
  homeTileFocused.value = !!homeTileLinks.value?.contains(event.target as Node | null);
}
function homeTileFocusOut(event: FocusEvent) {
  const next = event.relatedTarget as Node | null;
  homeTileFocused.value = !!homeTileLinks.value?.contains(next);
  if (!homeTile.value?.contains(next)) homeTileManual.value = false;
}
function homeTileClose() {
  homeTileCancelOpen();
  homeTileCancelClose();
  // Move focus out before the links become inert.
  if (homeTileLinks.value?.contains(document.activeElement)) homeTileToggle.value?.focus({ preventScroll: true });
  homeTileManual.value = false;
  homeTileManualFromMouse = false;
  homeTileFocused.value = false;
  homeTileHoverOpen.value = false;
  homeTileDismissed.value = homeTileHovered.value;
}
function homeTileToggleLinks(event: MouseEvent) {
  homeTileCancelOpen();
  homeTileCancelClose();
  if (homeTileExpanded.value) homeTileClose();
  else {
    homeTileManual.value = true;
    homeTileManualFromMouse = event.detail > 0 && homeTileHovered.value;
    homeTileDismissed.value = false;
  }
}
function homeTileEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented || (!homeTileExpanded.value && homeTileOpenTimer === undefined)) return;
  if (homeTile.value?.contains(document.activeElement)) event.preventDefault();
  homeTileClose();
}
function homeTileOutside(event: PointerEvent) {
  if ((homeTileExpanded.value || homeTileOpenTimer !== undefined) && !homeTile.value?.contains(event.target as Node | null)) homeTileClose();
}
onMounted(() => {
  document.addEventListener('keydown', homeTileEscape);
  document.addEventListener('pointerdown', homeTileOutside);
});
onBeforeUnmount(() => {
  homeTileCancelOpen();
  homeTileCancelClose();
  document.removeEventListener('keydown', homeTileEscape);
  document.removeEventListener('pointerdown', homeTileOutside);
});

defineProps<{
  department: {
    id: string;
    name: string;
    slug: string;
    icon: string;
    employeeCount: number | null;
    manager: { name: string; avatar: string } | null;
    quickLinks: Array<{ label: string; url: string }>;
  };
}>();
</script>

<style scoped>
/* Variant B: isolated to department cards; other UCard instances keep their theme. */
.department-card {
  --department-card-body: #fff;
  --department-card-header: #e5edf5;
  --department-card-footer: #e9f0f7;
  --department-card-icon: #c9d7e4;
  --department-card-icon-border: #acc0d1;
  --department-card-border: #ccd9e6;
  --department-card-shadow: 0 5px 18px rgba(35,74,109,.19),0 2px 4px rgba(35,74,109,.1);
  --department-card-shadow-hover: 0 9px 23px rgba(35,74,109,.29);
  background: var(--department-card-body);
  border: 1px solid var(--department-card-border);
  box-shadow: var(--department-card-shadow);
  overflow: hidden;
  transition: transform .2s ease, box-shadow .2s ease;
}
.department-card:hover { box-shadow: var(--department-card-shadow-hover); }
.department-card :deep(.department-card__header) {
  background: var(--department-card-header);
  border-bottom: 1px solid var(--department-card-border);
}
.department-card :deep(.department-card__body) { background: var(--department-card-body); }
.department-card :deep(.department-card__footer) {
  background: var(--department-card-footer);
  border-top: 1px solid var(--department-card-border);
}
.department-card__icon, .department-card__manager-avatar {
  background: var(--department-card-icon);
  border: 1px solid var(--department-card-icon-border);
}
.department-card__icon { flex: none; }
:global(html[data-space-contrast="high"] .department-card) {
  --department-card-body: #fff;
  --department-card-header: #f1f5f9;
  --department-card-footer: #f1f5f9;
  --department-card-icon: #e2e8f0;
  --department-card-icon-border: #475569;
  --department-card-border: #475569;
  --department-card-shadow: none;
  --department-card-shadow-hover: none;
}
@media (prefers-reduced-motion: reduce) {
  .department-card { transition: none; }
}
</style>
