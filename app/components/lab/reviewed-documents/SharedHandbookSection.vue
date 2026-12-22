<script setup lang="ts">
import HandbookExport from '../HandbookExport.vue'
import { onMounted, ref } from 'vue'
import AccessNotice from '~/components/access/AccessNotice.vue'
import ObjectsForm from '../ObjectsForm.vue'
import ManufacturersForm from '../ManufacturersForm.vue'
import ObjectCard from './ObjectCard.vue'
import Organizations from './Organizations.vue'
import Dictionaries from './Dictionaries.vue'
import { REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE as DICT, REVIEWED_DOCUMENTS_RESOURCE as RRD } from '~~/shared/lab-reviewed-documents/catalog'

const props = defineProps<{ section: 'objects' | 'organizations' }>()
const lab = ref(false), review = ref(false), loading = ref(true), unavailable = ref(false)
async function check() {
  loading.value = true
  unavailable.value = false
  async function allowed(resource:string, action='VIEW') {
    try {
      return (await $fetch<{allowed:boolean}>('/api/access/check', {query:{resource,action},retry:0})).allowed
    } catch {
      unavailable.value = true
      return false
    }
  }
  const objects = props.section === 'objects'
  const [common, registry, scope] = await Promise.all([
    allowed(objects ? 'lab.test-objects' : 'lab.manufacturers'),
    allowed(RRD),
    objects ? allowed(RRD,'CREATE') : allowed(DICT)
  ])
  lab.value = common
  review.value = registry && scope
  loading.value = false
}
onMounted(check)
</script>

<template>
  <p v-if="loading" class="p-4" role="status">Проверка прав доступа…</p>
  <AccessNotice v-else-if="!lab && !review" :unavailable="unavailable" @retry="check" />
  <template v-else-if="section === 'objects'">
    <ObjectsForm v-if="lab" :can-review="review" />
    <div v-else class="absolute inset-0 overflow-auto p-4">
      <header class="flex items-center justify-between gap-2 mb-3">
        <h1 class="text-xl font-bold">Объекты</h1>
        <HandbookExport kind="reviewObjects" />
      </header>
      <ObjectCard />
    </div>
  </template>
  <Organizations v-else-if="lab && review" />
  <ManufacturersForm v-else-if="lab" />
  <Dictionaries v-else section="counterparties" />
</template>
