<script setup lang="ts">
import { ref, computed } from 'vue'
import { handbookFilename, handbookTitles, xlsxType, type HandbookKind } from '~~/shared/lab-handbook-export'

const props = defineProps<{kind: HandbookKind}>()
const busy = ref(false)
const toast = useToast()
const hint = computed(() => props.kind === 'locations'
  ? 'Выгрузить в Excel места отбора по всем объектам'
  : `Выгрузить весь справочник «${handbookTitles[props.kind]}» в Excel без учёта поиска и фильтров`)

async function download() {
  if (busy.value) return
  busy.value = true
  const kind = props.kind
  try {
    const response = await fetch('/api/lab/handbook/export?kind=' + encodeURIComponent(kind), {
      credentials: 'same-origin', cache: 'no-store', headers: { Accept: xlsxType }
    })
    if (!response.ok) {
      const data = await response.json().catch(() => null)
      const message = response.status === 401 ? 'Войдите в Space повторно.'
        : response.status === 403 ? 'Недостаточно прав для просмотра справочника.'
        : data?.data?.message || 'Повторите попытку позже.'
      throw new Error(message)
    }
    if (response.headers.get('content-type')?.split(';')[0]?.trim() !== xlsxType)
      throw new Error('Сервер не вернул книгу Excel. Проверьте вход в Space.')
    const blob = await response.blob()
    if (!blob.size) throw new Error('Сервер вернул пустой файл.')
    const link = document.createElement('a')
    const url = URL.createObjectURL(blob)
    try {
      link.href = url
      link.download = handbookFilename(kind)
      document.body.appendChild(link)
      link.click()
    } finally {
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
    }
  } catch (error) {
    toast.add({
      title: 'Не удалось выгрузить справочник «' + handbookTitles[kind] + '»',
      description: error instanceof Error && !(error instanceof TypeError) ? error.message : 'Проверьте соединение и повторите попытку.',
      color: 'error'
    })
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <UButton type="button" color="neutral" variant="outline" size="sm" icon="lucide:download"
    class="shrink-0 whitespace-nowrap" :title="hint" :aria-label="hint"
    :loading="busy" :disabled="busy" :aria-busy="busy" @click="download">
    {{ busy ? 'Выгрузка…' : 'Excel' }}
  </UButton>
</template>
