<script setup lang="ts">
import {computed,ref,shallowRef,watch,onMounted,onBeforeUnmount} from 'vue'
import {displayRegistryDate as fmt} from '~~/shared/ointo-registry'
import {moscowDay} from '~~/shared/ointo-metrology'
import {tripDay} from '~~/shared/utils/diagnostic-trips'
import {bands,blankFilters,filterSchedules,options,prepare,type Entry,type Field,type ScheduleData} from '~~/shared/ointo-schedule'
import RegistryWorkspace from './RegistryWorkspace.vue'
import TripDateInput from '../diagnostic/trips/TripDateInput.vue'

import ReviewQueue from './ReviewQueue.vue'
import ReminderPreview from './ReminderPreview.vue'
import type {PersonalNotice} from '~~/shared/ointo-reminders'

const route=useRoute(),router=useRouter()
const reviewing=ref(false)
const admin=ref(false),showPreview=ref(false)
const notice=shallowRef<PersonalNotice|null>(null)
const noticeId=computed(()=>typeof route.query.notice==='string'?route.query.notice:'')
const registry=ref<InstanceType<typeof RegistryWorkspace>>()
const filters=ref(blankFilters()),entries=shallowRef<Entry[]>([])
const baseDay=ref(''),error=ref(''),busy=ref(true),exporting=ref(false),opening=ref(false)
const page=ref(1),size=ref(25),id=ref<number>(),viewport=ref<HTMLElement>()
const fields:{key:Field;title:string}[]=[
  {key:'typeId',title:'Вид обслуживания'},{key:'department',title:'Подразделение'},
  {key:'territory',title:'Территория'},{key:'molId',title:'МОЛ'}]
const scopedEntries=computed(()=>{
  if(!noticeId.value)return entries.value
  const due=new Map((notice.value?.items??[]).map(x=>[x.id,x.due]))
  return entries.value.filter(x=>due.get(x.id)===x.due)
})
const choices=computed(()=>fields.map(f=>{
  const values=options(scopedEntries.value,f.key)
  const selected=filters.value[f.key]
  if(selected&&!values.some(x=>x.value===selected))values.push({value:selected,name:'Нет совпадений'})
  return {...f,values}
}))
const dateError=computed(()=>{
  const {from,to}=filters.value
  if(from&&!tripDay(from)||to&&!tripDay(to))return 'Проверьте даты периода. Формат дд.мм.гггг.'
  return from&&to&&from>to?'Конец периода должен быть не раньше начала.':''
})
const filtered=computed(()=>filterSchedules(dateError.value?[]:scopedEntries.value,filters.value))
const total=computed(()=>filtered.value.rows.length)
const pages=computed(()=>Math.max(1,Math.ceil(total.value/size.value)))
const start=computed(()=>(page.value-1)*size.value)
const visible=computed(()=>filtered.value.rows.slice(start.value,start.value+size.value))
const selected=computed(()=>visible.value.find(x=>x.id===id.value)||visible.value[0])
const available=computed(()=>bands.filter(([key])=>key!=='pause'&&key!=='none'||scopedEntries.value.some(x=>x.status.tone===key)||filters.value.band===key))
const canExport=computed(()=>!!total.value&&!busy.value&&!exporting.value&&!dateError.value)
let ticket=0,tick:ReturnType<typeof setInterval>|undefined
async function load(){
  const current=++ticket
  const keep=selected.value?.id
  busy.value=true;error.value=''
  try{
    const data=await $fetch<ScheduleData & {canPreviewReminders?:boolean}>('/api/ointo/metrology',{retry:0})
    const active=noticeId.value?(await $fetch<PersonalNotice[]>('/api/ointo/reminders',{query:{notice:noticeId.value},retry:0})).find(x=>x.id===noticeId.value):null
    if(current!==ticket)return
    admin.value=!!data.canPreviewReminders
    notice.value=active||null
    entries.value=prepare(data);baseDay.value=data.today
    const i=filtered.value.rows.findIndex(x=>x.id===keep)
    page.value=i<0?Math.min(page.value,pages.value):Math.floor(i/size.value)+1
    id.value=i<0?undefined:keep
  }catch{
    if(current===ticket){admin.value=false;notice.value=null;showPreview.value=false;entries.value=[];baseDay.value='';error.value='Не удалось загрузить графики. Проверьте доступ и обновите список.'}
  }finally{if(current===ticket)busy.value=false}
}
function reset(){filters.value=blankFilters();page.value=1;error.value='';if(!entries.value.length)void load()}
watch(noticeId,()=>{filters.value=blankFilters();page.value=1;notice.value=null;void load()})
watch([filters,size],()=>{page.value=1;id.value=undefined;if(viewport.value)viewport.value.scrollTop=0},{deep:true})
watch(page,()=>{if(viewport.value)viewport.value.scrollTop=0})
onMounted(()=>{void load();tick=setInterval(()=>{if(!busy.value&&baseDay.value&&moscowDay()!==baseDay.value)void load()},60000)})
onBeforeUnmount(()=>{++ticket;clearInterval(tick)})
async function open(r:Entry){
  if(opening.value||busy.value||!registry.value)return
  opening.value=true;error.value=''
  try{await registry.value.openSchedule(r.assetId,r.id)}
  catch(e){error.value=e instanceof Error?e.message:'Ошибка при открытии.'}
  finally{opening.value=false}
}
async function download(){
  if(!canExport.value)return
  exporting.value=true;error.value=''
  const rows=filtered.value.rows,day=baseDay.value
  try{
    const {scheduleExcel}=await import('~~/shared/ointo-schedule-excel')
    const bytes=await scheduleExcel(rows,day)
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}))
    const a=document.createElement('a')
    a.download='ОИТО-Метрология-'+day+'.xlsx';a.href=url
    document.body.appendChild(a);a.click();a.remove()
    setTimeout(()=>URL.revokeObjectURL(url),60000)
  }catch{error.value='Не удалось сформировать файл Excel. Повторите выгрузку.'}
  finally{exporting.value=false}
}
defineExpose({canExport,exporting,download})
</script>
<template>
  <section class="schedule" aria-label="Метрология">
    <header class="line">
      <h1>Метрология</h1>
      <span v-if="baseDay" class="asof"><Icon name="lucide:calendar-days"/> На {{ fmt(baseDay) }}</span>
      <button v-if="admin" type="button" @click="reviewing=true"><Icon name="lucide:clipboard-check"/> На проверку</button>
      <button v-if="admin" type="button" @click="showPreview=true"><Icon name="lucide:bell"/> Напоминания</button>
      <button type="button" aria-label="Обновить графики" title="Обновить графики" :disabled="busy" @click="load"><Icon name="lucide:refresh-cw"/></button>
    </header>
    <ReviewQueue v-if="admin&&reviewing" @close="reviewing=false" @changed="load"/>
    <ReminderPreview v-if="admin&&showPreview" @close="showPreview=false"/>
    <div v-if="noticeId" class="line notice">
      <span v-if="busy">Загрузка сводки…</span>
      <span v-else-if="notice">Напоминание за {{ fmt(notice.day) }} · Актуальных графиков — {{ scopedEntries.length }}</span>
      <span v-else>В этой сводке нет доступных графиков.</span>
      <button type="button" @click="router.replace({path:'/departments/ointo',query:{module:'metrology'}})">Все графики</button>
    </div>
    <nav aria-label="Отбор по сроку" class="bands">
      <button v-for="[key,label,icon] of available" :key="key" :data-tone="key" :aria-pressed="filters.band===key" @click="filters.band=key">
        <span class="mark"><Icon :name="'lucide:'+icon"/></span>
        <span><strong>{{ busy?'…':filtered.counts[key].toLocaleString('ru-RU') }}</strong>{{ label }}</span>
      </button>
    </nav>
    <p v-if="error" role="alert" class="work-error">{{ error }}</p>
    <div class="layout">
      <section class="sheet" aria-label="Графики обслуживания" :aria-busy="busy">
        <div class="tools">
          <label class="search"><Icon name="lucide:search"/><input type="search" v-model="filters.q" maxlength="160" aria-label="Поиск оборудования" placeholder="Название, код, номер, МОЛ" /></label>
          <select v-for="f of choices" :key="f.key" v-model="filters[f.key]" :aria-label="f.title" :title="f.title">
            <option value="">{{ f.title }}</option>
            <option v-for="o in f.values" :key="o.value" :value="o.value">{{ o.name }}</option>
          </select>
        </div>
        <div class="period">
          <span>Следующий срок</span>
          <label>с <TripDateInput v-model="filters.from" label="Срок с" /></label>
          <label>по <TripDateInput v-model="filters.to" label="Срок по" /></label>
          <button type="button" @click="reset"><Icon name="lucide:rotate-ccw"/> Сбросить</button>
        </div>
        <div class="scroll" ref="viewport">
          <table>
            <colgroup><col style="width:31%"><col style="width:17%"><col style="width:16%"><col style="width:16%"><col style="width:20%"></colgroup>
            <thead><tr><th>Оборудование</th><th>Подразделение</th><th>Обслуживание</th>
              <th :aria-sort="filters.descending?'descending':'ascending'"><button type="button" @click="filters.descending=!filters.descending">След. срок <Icon :name="filters.descending?'lucide:arrow-down':'lucide:arrow-up'"/></button></th><th>Статус</th>
            </tr></thead>
            <tbody v-if="!busy"><tr v-for="r of visible" :key="r.id" :aria-selected="selected?.id===r.id" tabindex="0" @click="id=r.id" @dblclick="open(r)" @keydown.enter.self.prevent="open(r)" @keydown.space.self.prevent="id=r.id">
              <td><button class="item" type="button" :title="r.name+' · Открыть карточку'" @click.stop="id=r.id;open(r)" @dblclick.stop>{{ r.name }}</button>
                <small :title="r.equipmentCode">{{ r.inventoryNumber||r.equipmentCode }}</small></td>
              <td :title="r.department||''">{{ r.department||'—' }}</td><td :title="r.type">{{ r.type }}</td>
              <td>{{ fmt(r.due) }}</td><td><span :data-tone="r.status.tone" class="tag">{{ r.status.label }}</span></td>
            </tr></tbody>
          </table>
          <p class="empty" role="status" v-if="busy||!total">{{busy?'Загрузка графиков…':dateError||(!entries.length?'Действующих графиков нет.':'Совпадений нет. Измените условия отбора.') }}</p>
        </div>
        <footer>
          <span aria-live="polite">{{ total?start+1:0 }}–{{ start+visible.length }} из {{ total }}</span>
          <select v-model.number="size" aria-label="Строк на странице"><option v-for="n of [10,25,50,100]" :key="n" :value="n">По {{ n }}</option></select>
          <button :disabled="page<=1||busy" aria-label="Предыдущая страница" @click="page--">‹</button>
          {{ page }} / {{ pages }}
          <button :disabled="page>=pages||busy" aria-label="Следующая страница" @click="page++">›</button>
        </footer>
      </section>
      <aside v-if="selected&&!busy" class="sheet" aria-live="polite">
        <h2>Выбранное оборудование <Icon name="lucide:box"/></h2>
        <div class="detail">
          <div class="hero"><span class="mark"><Icon name="lucide:gauge"/></span><div><h3>{{ selected.name }}</h3>
            <small>{{ selected.inventoryNumber?'Инв. № '+selected.inventoryNumber:'Без инвентарного номера' }}</small></div></div>
          <div class="next" :data-tone="selected.status.tone">Следующий срок
            <div><b>{{ fmt(selected.due) }}</b>{{ selected.status.label }}</div>
          </div>
          <h3>Обслуживание</h3>
          <dl><dt>Вид</dt><dd>{{ selected.type }}</dd><dt>Периодичность</dt><dd>{{ selected.intervalMonths?selected.intervalMonths+' мес.':'—' }}</dd>
            <dt>Дата проведения</dt><dd>{{ fmt(selected.performed) }}</dd><dt>Документ №</dt><dd>{{ selected.reference||'—' }}</dd>
            <dt>Файлов у записи</dt><dd>{{ selected.linked }}</dd></dl>
          <h3>Сведения о приборе</h3>
          <dl><dt>Подразделение</dt><dd>{{ selected.department||'—' }}</dd>
            <dt>Территория</dt><dd>{{ selected.territory||'—' }}</dd><dt>МОЛ</dt><dd>{{ selected.mol||'—' }}</dd>
            <dt>Код</dt><dd>{{ selected.equipmentCode }}</dd><dt>Заводской №</dt><dd>{{ selected.serialNumber||'—' }}</dd></dl>
        </div>
        <button type="button" class="work-primary" :disabled="opening" @click="open(selected)">Открыть карточку <Icon name="lucide:arrow-right"/></button>
      </aside>
    </div>
    <RegistryWorkspace ref="registry" card-only @changed="load"/>
  </section>
</template>
<style scoped>
.schedule{--blue:var(--work-accent);--soft:color-mix(in srgb,var(--blue) 6%,var(--work-panel));--sub:var(--work-muted);--line:var(--work-line);--bg:var(--work-panel);display:flex;flex-direction:column;gap:12px;min-width:0;container-type:inline-size;font-size:13px}
.schedule button,.asof,.line,.period,footer,.hero,aside h2,.next div{display:flex;align-items:center;gap:8px}
.schedule button{justify-content:center;font-size:13px;line-height:1.35}
.line{flex-wrap:wrap}.notice{background:var(--soft);border:1px solid var(--line);padding:8px 12px;border-radius:7px;justify-content:space-between}
.line h1{margin-right:auto;font-size:23px}.asof,.period,footer{color:var(--sub)}
.schedule :deep(.iconify){font-size:16px;flex:none}
.bands{display:flex;gap:10px;flex-wrap:wrap}
[data-tone]{--fg:var(--sub);--wash:color-mix(in srgb,var(--fg) 10%,var(--bg))}
[data-tone=all]{--fg:var(--blue)}[data-tone=late]{--fg:#bf3041}[data-tone=soon]{--fg:#a34d09}[data-tone=near]{--fg:#886400}[data-tone=good]{--fg:#117747}
:global(html.dark .schedule [data-tone=late]){--fg:#ffa5ae}
:global(html.dark .schedule [data-tone=soon]){--fg:#ffb978}
:global(html.dark .schedule [data-tone=near]){--fg:#ffda70}
:global(html.dark .schedule [data-tone=good]){--fg:#70dfb4}
.bands button,.sheet{border:1px solid var(--line);background:var(--bg);border-radius:9px;min-width:0;overflow:hidden}
.bands button{flex:1 1 140px;justify-content:flex-start;text-align:left;padding:11px 14px;gap:12px;font-size:12.5px;color:var(--sub)}
.bands button[aria-pressed=true]{background:var(--soft);border-color:var(--blue);box-shadow:inset 0 0 0 1px var(--blue)}
.mark{width:40px;height:40px;display:grid;place-items:center;border-radius:10px;background:var(--wash);color:var(--fg);flex:none}
.mark :deep(.iconify){font-size:22px}.bands strong{display:block;font-size:22px;line-height:1.25;color:var(--work-text)}
.layout{display:grid;grid-template-columns:minmax(0,1fr) clamp(306px,24%,375px);gap:14px;align-items:start}
.sheet{display:flex;flex-direction:column}
.tools{display:grid;grid-template-columns:minmax(195px,1.65fr) minmax(140px,1fr) repeat(3,minmax(0,1fr));padding:12px 13px 0;gap:8px}
.schedule input:not([type=date]),.schedule select,.schedule :deep(.trip-date-text){color:var(--work-text);width:100%;min-width:0;height:33px;line-height:1.3;font-size:13px;padding:5px 8px;border:1px solid var(--line);background:var(--bg);border-radius:6px}
.search{position:relative;min-width:0}.search :deep(.iconify){position:absolute;top:9px;left:10px;color:var(--sub)}.schedule .search input[type=search]{padding-left:34px}
.period{padding:9px 13px;flex-wrap:wrap}.period label{display:flex;flex-direction:row;gap:6px;align-items:center}.period button,.schedule th button{background:none;border:0;color:var(--blue);padding:3px}
.period button{margin-left:auto}.period :deep(.trip-date-control){position:relative;width:139px}
.schedule .period :deep(input.trip-date-text){padding-right:32px}.period :deep(.trip-date-calendar){position:absolute;inset:1px 1px 1px auto;width:31px;display:grid;place-items:center;border-left:1px solid var(--line)}
.period :deep(input[type=date]){position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;height:100%;padding:0}
.period :deep(.trip-date-calendar:focus-within){outline:2px solid var(--blue)}
.scroll{overflow:auto;max-height:max(305px,calc(100dvh - 392px));border-block:1px solid var(--line)}
table{border-collapse:separate;border-spacing:0;font-size:13px;text-align:left;table-layout:fixed;width:100%;min-width:820px}
th,td{padding:7px 10px;border-bottom:1px solid var(--line);text-overflow:ellipsis;overflow:hidden;white-space:nowrap;line-height:1.4}
th{position:sticky;top:0;z-index:1;color:var(--sub);background:color-mix(in srgb,var(--sub) 8%,var(--bg));font-size:12px;font-weight:600}
.schedule th button{font-size:12px;font-weight:600}
tbody tr{cursor:pointer}tbody tr:hover,tr[aria-selected=true]{background:var(--soft)}tr:focus-visible{outline:2px solid var(--blue);outline-offset:-2px}
tr[aria-selected=true] td:first-child{box-shadow:inset 3px 0 var(--blue)}td small,.hero small{display:block;color:var(--sub);font-size:12px;margin-top:3px;text-overflow:ellipsis;overflow:hidden}
.schedule .item{display:block;text-align:left;border:0;background:none;padding:0;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:550;font-size:13.5px}
.schedule .item:hover,tr[aria-selected=true] .item{color:var(--blue)}
.tag{display:inline-flex;align-items:center;gap:5px;border-radius:5px;background:var(--wash);color:var(--fg);font-size:12px;padding:4px 7px;font-weight:550;white-space:normal}
.tag:before{content:'';height:7px;width:7px;flex:none;border-radius:50%;background:currentColor}
.schedule .empty{text-align:center;padding:35px 12px;color:var(--sub)}
footer{padding:8px 13px;justify-content:flex-end;flex-wrap:wrap}footer span{margin-right:auto}.schedule footer select{width:auto;height:29px}.schedule footer button{font-size:19px;height:29px}
aside h2{font-size:15px;justify-content:space-between;padding:13px 16px;border-bottom:1px solid var(--line)}aside h2 :deep(.iconify){color:var(--sub)}
.detail{padding:15px 16px 0;overflow-wrap:anywhere;overflow:auto;max-height:max(310px,calc(100dvh - 372px))}
.hero{gap:11px}.hero h3{font-size:15px;line-height:1.35}.hero .mark{background:var(--soft);color:var(--blue);width:52px;height:52px}.hero .mark :deep(.iconify){font-size:30px}
.next{border-radius:7px;background:var(--wash);color:var(--fg);padding:10px 12px;margin:14px 0}.next div{justify-content:space-between;flex-wrap:wrap;font-weight:550}.next b{font-size:18px}
aside dl{display:grid;grid-template-columns:auto 1fr;gap:8px;margin:9px 0 12px;font-size:12.5px}
aside dl:first-of-type{padding-bottom:13px;border-bottom:1px solid var(--line)}
dt{color:var(--sub)}dd{margin:0;text-align:right;font-weight:500}
.schedule aside button{margin:4px 15px 14px;min-height:38px}
@container(max-width:1100px){.layout{grid-template-columns:100%}.schedule aside{display:grid;grid-template-columns:1fr}.detail{max-height:none}.tools{grid-template-columns:2fr 1fr 1fr}.bands button{padding:9px;gap:8px}.mark{height:32px;width:32px}}
@container(max-width:690px){.tools{grid-template-columns:repeat(2,minmax(0,1fr))}.search{grid-column:1/-1}.bands button{flex-basis:120px}.bands strong{font-size:18px}.line h1{font-size:19px}.period>span{width:100%}.period :deep(.trip-date-control){width:120px}.asof{font-size:12px}.line{flex-wrap:wrap}}

@container(max-width:850px){
  .scroll{max-height:max(360px,53dvh)}
  .scroll table,.scroll thead,.scroll tbody{width:100%;display:block;min-width:0}
  .scroll colgroup,.scroll th:not(:nth-child(4)){display:none}
  .scroll thead{position:sticky;top:0;z-index:1}
  .scroll thead tr,.scroll th:nth-child(4){display:block}
  .scroll th:nth-child(4) button{padding:0}
  .scroll tbody tr{display:grid;grid-template-columns:minmax(0,1fr) auto;padding:9px 12px;gap:4px 8px;border-bottom:1px solid var(--line)}
  .scroll tr[aria-selected=true]{box-shadow:inset 3px 0 var(--blue)}
  .scroll tbody td{border:0;padding:0;box-shadow:none;font-size:12px}
  .scroll tbody td:first-child{grid-column:1/-1;display:flex;gap:6px;justify-content:space-between;align-items:center}
  .scroll .item{white-space:normal;overflow-wrap:anywhere;min-width:0}
  .scroll td small{flex:none;max-width:36%}
  .scroll td:nth-child(3){grid-row:3;grid-column:1;color:var(--sub)}
  .scroll td:nth-child(4){grid-row:2;grid-column:2;text-align:right;font-weight:600}
  .scroll td:last-child{text-align:right;max-width:162px}
  .scroll .tag{font-size:11px;padding:2px 5px}
}
@container(max-width:500px){
  .bands{gap:6px}.bands button{padding:7px 9px;flex:1 1 44%;font-size:11.5px}
  .bands button:first-child{flex-basis:100%}.bands button:first-child strong{display:inline;margin-right:7px}
  .schedule .period :deep(.trip-date-control){width:116px}
  .schedule footer{gap:5px;padding:8px;font-size:12px}
}
</style>
