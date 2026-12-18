<script setup lang="ts">
import {computed,ref,shallowRef,onMounted,watch} from 'vue'
import Modal from '../work/Modal.vue'
import RegistryWorkspace from './RegistryWorkspace.vue'
import {selectReview,type ReviewRow,type ReviewFilter} from '~~/shared/ointo-review'
import {displayRegistryDate as fmt} from '~~/shared/ointo-registry'
const emit=defineEmits<{close:[],changed:[]}>()
const registry=ref<InstanceType<typeof RegistryWorkspace>>()
const rows=shallowRef<ReviewRow[]>([])
const page=ref(1),busy=ref(false),opening=ref(false),error=ref('')
const blank=():ReviewFilter=>({state:'all',reason:'',kind:'',text:''})
const filters=ref(blank())
const reasons=computed(()=>[...new Set(rows.value.flatMap(x=>x.reasons))].sort((a,b)=>a.localeCompare(b,'ru')))
const kinds=computed(()=>[...new Set(rows.value.map(x=>x.kind))])
const filtered=computed(()=>selectReview(rows.value,filters.value))
const pages=computed(()=>Math.max(1,Math.ceil(filtered.value.length/20)))
const visible=computed(()=>filtered.value.slice((page.value-1)*20,page.value*20))
const attached=computed(()=>rows.value.filter(x=>x.schedules.length).length)
const missing=computed(()=>rows.value.filter(x=>!x.assetId).length)
watch(filters,()=>{page.value=1},{deep:true})
async function load(){
  busy.value=true;error.value=''
  try{
    rows.value=await $fetch<ReviewRow[]>('/api/ointo/metrology-review',{retry:0})
    page.value=Math.min(page.value,pages.value)
  }catch(e:any){
    rows.value=[]
    error.value=e?.response?.status===503?'Файл сверки недоступен. Проверьте metrology-review-v1.json в закрытом хранилище ОИТО.':'Не удалось загрузить список. Проверьте доступ.'
  }finally{busy.value=false}
}
async function open(item:ReviewRow){
  if(!item.assetId||!registry.value||opening.value)return
  opening.value=true;error.value=''
  try{await registry.value.openSchedule(item.assetId,item.schedules[0]?.id)}
  catch{error.value='Не удалось открыть карточку. Обновите список и повторите попытку.'}
  finally{opening.value=false}
}
function refresh(){emit('changed');void load()}
onMounted(load)
</script>
<template>
  <Modal grey-header wide expandable title="Метрология · На проверку" subtitle="Карточки, отложенные при импорте 17.12.2026" icon="lucide:clipboard-check" @close="emit('close')">
    <div class="review">
      <p>Сверьте сведения из Excel с документами в карточке. Наличие графика само по себе не подтверждает правильность исходных данных.</p>
      <div class="filters">
        <label>Поиск<input v-model.trim="filters.text" type="search" placeholder="Код, название, номер, строка Excel"></label>
        <label>Причина<select v-model="filters.reason"><option value="">Все причины</option><option v-for="r in reasons" :key="r">{{ r }}</option></select></label>
        <label>Вид в Excel<select v-model="filters.kind"><option value="">Все виды</option><option v-for="k in kinds" :key="k">{{ k }}</option></select></label>
        <label>Состояние в Space<select v-model="filters.state">
          <option value="all">Все ({{ rows.length }})</option><option value="missing">Без графика ({{ rows.length-attached-missing }})</option>
          <option value="present">Есть график ({{ attached }})</option><option value="unknown">Нет совпадения ({{ missing }})</option>
        </select></label>
      </div>
      <p v-if="error" role="alert" class="work-error">{{ error }}</p>
      <p v-if="busy" role="status">Сверяем карточки…</p>
      <p v-else-if="!filtered.length&&!error">По этим условиям карточек нет.</p>
      <div class="scroll" v-else-if="visible.length" :key="page+'-'+JSON.stringify(filters)">
        <table>
          <thead><tr><th>Оборудование</th><th>Исходные сведения</th><th>Что проверить</th><th>Графики в Space</th></tr></thead>
          <tbody><tr v-for="r in visible" :key="r.line">
            <td><b>{{ r.name }}</b><small>{{ r.code }} · Строка {{ r.line }}</small><small v-if="r.inventory">Инв. № {{ r.inventory }}</small></td>
            <td>{{ r.kind }} · {{ r.flag }}<small>Проведение {{ r.last||'—' }}<br>Срок {{ r.due||'—' }}<br>Период, мес. {{ r.interval||'—' }}<br>№ {{ r.reference||'—' }}</small></td>
            <td><div class="reason" v-for="reason in r.reasons" :key="reason">{{ reason }}</div></td>
            <td><template v-if="r.assetId">
              <div v-for="s in r.schedules" :key="s.id">{{ s.type }} · {{ s.suspended?'Приостановлено':s.due?fmt(s.due):'Без срока' }}</div>
              <div v-if="!r.schedules.length">Без графика</div>
              <button type="button" :disabled="opening" @click="open(r)">Открыть карточку</button>
            </template><span v-else>Проверьте код и идентификатор</span></td>
          </tr></tbody>
        </table>
      </div>
    </div>
    <template #footer>
      <div class="controls">
        <button type="button" @click="filters=blank()">Сбросить</button>
        <button type="button" :disabled="busy" @click="load">Обновить</button>
        <span role="status">Найдено {{ filtered.length }} из {{ rows.length }}</span>
        <button type="button" aria-label="Назад" :disabled="page<=1" @click="page--">‹</button>
        <span>{{ page }} / {{ pages }}</span>
        <button type="button" aria-label="Далее" :disabled="page>=pages" @click="page++">›</button>
        <button type="button" @click="emit('close')">Закрыть</button>
      </div>
    </template>
  </Modal>
  <RegistryWorkspace ref="registry" card-only @changed="refresh"/>
</template>
<style scoped>
.review{font-size:13px;line-height:1.4;min-width:0}
.filters{display:grid;grid-template-columns:1.4fr 1.25fr 1fr 1fr;gap:10px;margin:12px 0}
.filters label{min-width:0}.filters input,.filters select{display:block;width:100%;margin-top:4px}
.scroll{overflow:auto;max-height:52dvh;border:1px solid var(--work-line);border-radius:6px}
table{table-layout:fixed;min-width:820px;width:100%;border-collapse:separate;border-spacing:0}
th,td{text-align:left;vertical-align:top;padding:9px;overflow-wrap:anywhere;border-bottom:1px solid var(--work-line)}
th{position:sticky;top:0;background:var(--work-panel);z-index:1}
th:first-child{width:28%}th:last-child{width:21%}
td small{display:block;font-size:12px;color:var(--work-muted);margin-top:4px}
.reason{border-left:3px solid #cd8c28;margin-bottom:5px;padding-left:7px}
td button{margin-top:8px;color:var(--work-accent)}
.controls{display:flex;align-items:center;flex-wrap:wrap;gap:8px;width:100%;font-size:13px}
.controls span:first-of-type{margin-right:auto}
@media(max-width:760px){.filters{grid-template-columns:1fr 1fr}}
</style>
