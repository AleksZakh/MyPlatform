<!-- /app/components/sidebar/menu.vue -->
<template>
  <aside class="sidebar p-2 relative">

    <!-- Кнопка сворачивания меню -->
    <button
      type="button"
      class="absolute toggle-icon right-1 top-1"
      :aria-label="isCollapsed ? 'Развернуть меню' : 'Свернуть меню'"
      @click="$emit('toggle')"
    >
      <span
        class="toggle-icon"
        :class="{ rotated: isCollapsed }"
      >
        <Icon
          name="streamline-freehand-color:navigation-page-right"
          size="13"
        />
      </span>
    </button>


    <!-- Меню отображаем только авторизованному пользователю -->
    <nav v-if="loggedIn">


      <NuxtLink
        v-for="item in visibleMenuItems"
        :key="item.url"
        :to="menuDestination(item.url)"
        class="
          flex
          items-center
          menu-item
          py-1
          px-3
          text-lg
          text-balance
          rounded-lg
          w-full
          transition-all
          cursor-pointer
        "
      >
        <UTooltip :text="item.tooltip">

          <span class="icon flex items-center"><span class="sidebar-icon-backdrop">
            <Icon
              :name="item.icon"
              class="sidebar-menu-glyph"
              size="22"
            /></span>
          </span>


          <span
            v-if="!isCollapsed"
            class="text flex items-center"
          >
            {{ item.title }}
          </span>

        </UTooltip>

      </NuxtLink>

    </nav>

  </aside>
</template>


<script setup lang="ts">

import {
  computed,
  ref,
  watch,
} from 'vue'

const route = useRoute()
function menuDestination(url: string) {
  const department = route.path.match(/^\/departments\/([^/]+)/)?.[1]
  return url === '/projects' && department ? `/departments/${department}/projects` : url
}

import {
  menuItems,
} from './menu.data'

import type {
  MenuItem,
} from './menu.data'


/**
 * ============================================================
 * Авторизация
 * ============================================================
 */
const {
  loggedIn,
  user,
} = useUserSession()


/**
 * ============================================================
 * Права навигации
 * ============================================================
 *
 * Пока в боковом меню защищён только AdminCenter.
 *
 * Сервер остаётся единственным источником истины:
 * наличие пункта в меню само по себе доступ не даёт.
 */
const canViewAdminCenter =
  ref(false)

const isLoadingMenuPermissions =
  ref(false)


async function loadMenuPermissions() {
  if (
    !loggedIn.value
  ) {
    canViewAdminCenter.value =
      false

    return
  }


  isLoadingMenuPermissions.value =
    true

  try {
    const capability = await $fetch<{ allowed: boolean }>(
      '/api/access/check',
      { query: { resource: 'admin.center', action: 'VIEW' } },
    )

    canViewAdminCenter.value =
      capability.allowed === true

  } catch (error: any) {
    const statusCode =
      Number(
        error?.statusCode ??
        error?.status ??
        error?.response
          ?.status ??
        0,
      )

    if (
      statusCode === 401 ||
      statusCode === 403
    ) {
      canViewAdminCenter.value =
        false

      return
    }


    /**
     * При технической ошибке не показываем
     * административный пункт "на всякий случай".
     *
     * Это fail-closed поведение.
     */
    canViewAdminCenter.value =
      false

    console.error(
      '[sidebar menu] Не удалось проверить доступ к AdminCenter:',
      error,
    )

  } finally {
    isLoadingMenuPermissions.value =
      false
  }
}


function canShowMenuItem(
  item:
    MenuItem,
): boolean {
  if (item.url === '/surveys') return user.value?.authType === 'DOMAIN';
  if (
    !item.permission
  ) {
    return true
  }


  if (
    item.permission.resource ===
      'admin.center' &&
    item.permission.action ===
      'VIEW'
  ) {
    return (
      canViewAdminCenter.value
    )
  }


  /**
   * Для неизвестного защищённого пункта
   * используем fail-closed:
   * пока нет серверной проверки — не показываем.
   */
  return false
}


const visibleMenuItems =
  computed(
    () =>
      menuItems.filter(
        canShowMenuItem,
      ),
  )


watch(
  loggedIn,
  async value => {
    if (!value) {
      canViewAdminCenter.value =
        false

      return
    }

    await loadMenuPermissions()
  },
  {
    immediate:
      true,
  },
)


/**
 * ============================================================
 * Props
 * ============================================================
 */
defineProps<{
  isCollapsed:
    boolean
}>()


/**
 * ============================================================
 * Events
 * ============================================================
 */
defineEmits<{
  toggle: []
}>()

</script>


<style scoped>

.sidebar {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  white-space: nowrap;
  padding-top: 34px;
}


.menu-item {
  display: flex;
  align-items: center;
  padding: 10px;
}


.icon {
  font-size: 20px;
  min-width: 40px;
  text-align: center;
}


.toggle-btn {
  background: none;
  border: none;
  cursor: pointer;
  padding: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
}


.toggle-icon {
  display: inline-block;
  transition: transform 0.8s ease;
}


.toggle-icon.rotated {
  transform: rotate(180deg);
}

/* Gray tiles preserve the original multicolour icons in graphite mode. */
.sidebar-icon-backdrop{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;margin-right:10px;border-radius:7px;flex-shrink:0}
:global(.dark) .sidebar-icon-backdrop{background:#9ca3af}
:global(.dark) button.toggle-icon{background:#9ca3af;border-radius:4px;padding:2px;line-height:1}
</style>