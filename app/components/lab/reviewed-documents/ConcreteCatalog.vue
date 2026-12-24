<script setup lang="ts">
import {useReviewFeedback} from './reviewFeedback'
const {errors,notices}=useReviewFeedback()
import HandbookExport from '../HandbookExport.vue'
import { computed, ref, onMounted } from 'vue'
import { axes, limits, labels, prefix, valueAllowed, normalizeValue, type Axis } from '~~/shared/lab-reviewed-documents/concrete'
import { REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE as resource } from '~~/shared/lab-reviewed-documents/catalog'

type Row={id:number;axis:Axis;value:string;version:number;isActive:boolean}
const url='/api/lab/reviewed-documents/concrete-values'
const axis=ref<Axis>('B')
const canCreate=ref(false),canUpdate=ref(false),busy=ref(false)
const error=ref(''),notice=ref(''),draft=ref(''),editing=ref<Row|null>(null)
const rows=ref<Row[]>([])
const current=computed(()=>rows.value.filter(row=>row.axis===axis.value))
const range=computed(()=>limits[axis.value].map(n=>String(n).replace('.',',')).join('–'))
function message(e:any){return e?.data?.data?.message||e?.data?.message||'Не удалось выполнить операцию.'}
function reset(a:Axis=axis.value){
  axis.value=a;editing.value=null;draft.value='';error.value='';notice.value=''
}
async function reload(){
  reset();busy.value=true
  try{
    rows.value=await $fetch<Row[]>(url,{query:{manage:1},retry:0})
    const check=(action:string)=>$fetch<{allowed:boolean}>('/api/access/check',{query:{resource,action},retry:0})
    const [c,u]=await Promise.all([check('CREATE'),check('UPDATE')])
    canCreate.value=c.allowed;canUpdate.value=u.allowed
  }catch(e){error.value=message(e)}
  finally{busy.value=false}
}
onMounted(reload)
function edit(row:Row){reset();editing.value=row;draft.value=row.value}
async function save(toggle?:Row){
  if(busy.value)return
  const row=toggle||editing.value
  const value=normalizeValue(axis.value,toggle?.value??draft.value)
  error.value='';notice.value=''
  if(!value||!valueAllowed(axis.value,value)){
    error.value='Введите '+(axis.value==='B'?'число':'целое число')+' в диапазоне '+range.value+'.'
    return
  }
  busy.value=true
  try{
    await $fetch(url,{method:'POST',headers:{'x-space-rrd':'1'},retry:0,body:{
      axis:axis.value,value,...(row?{id:row.id,version:row.version,isActive:toggle?!toggle.isActive:row.isActive}:{})
    }})
    reset()
    notice.value='Изменения сохранены. В карточках новый список появится при следующем открытии.'
    try{rows.value=await $fetch<Row[]>(url,{query:{manage:1},retry:0})}
    catch{error.value='Не удалось обновить строки. Нажмите «Обновить».'}
  }catch(e){error.value=message(e)}
  finally{busy.value=false}
}

errors(()=>error.value)
notices(()=>notice.value)
</script>
<template>
  <section class="catalog">
    <header><h2 class="grow">Бетонные смеси · Список № 11</h2><HandbookExport kind="concrete" /><UButton color="neutral" variant="outline" :disabled="busy" @click="reload">Обновить</UButton></header>
    <p>Начальные ряды предварительные. Отключённые значения исчезнут из выбора. Сохранённые записи РРД останутся без изменений.</p>
    <div class="tabs" role="group" aria-label="Характеристика">
      <button v-for="key in axes" :key="key" type="button" :disabled="busy" :aria-pressed="axis===key" @click="reset(key)">{{ labels[key] }}</button>
    </div>
    <form v-if="canCreate||editing" @submit.prevent="save()">
      <label>{{ prefix[axis] }} <input v-model="draft" :disabled="busy" :aria-label="labels[axis]" :placeholder="range" maxlength="10" :inputmode="axis==='B'?'decimal':'numeric'"/></label>
      <UButton type="submit" :disabled="busy||!draft.trim()">{{ editing?'Сохранить':'Добавить' }}</UButton>
      <UButton v-if="editing" type="button" color="neutral" variant="outline" :disabled="busy" @click="reset()">Отмена</UButton>
      <span>Диапазон {{ range }}</span>
    </form>
    <p v-if="error" class="text-error" role="alert">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <table>
      <thead><tr><th>Значение</th><th>Состояние</th><th v-if="canUpdate">Действия</th></tr></thead>
      <tbody>
        <tr v-for="row in current" :key="row.id" :class="{active:editing?.id===row.id}">
          <td><b>{{ prefix[axis] }}{{ row.value }}</b></td><td>{{ row.isActive?'Доступно':'Отключено' }}</td>
          <td v-if="canUpdate">
            <UButton size="xs" variant="ghost" :disabled="busy||!!editing" @click="edit(row)">Изменить</UButton>
            <UButton size="xs" variant="ghost" color="neutral" :disabled="busy||!!editing" @click="save(row)">{{ row.isActive?'Отключить':'Вернуть' }}</UButton>
          </td>
        </tr>
      </tbody>
    </table>
    <p v-if="busy" role="status">Обработка…</p><p v-else-if="!current.length&&!error">Значений пока нет.</p>
  </section>
</template>
<style scoped>
.catalog{position:absolute;inset:0;overflow:auto;padding:14px;font-size:13px}
.catalog header,.tabs,.catalog form{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:10px 0}
.catalog header{justify-content:space-between;margin-top:0}.catalog h2{font-size:18px;font-weight:650}
.tabs button,.catalog input{border:1px solid var(--ui-border,#ccd4df);border-radius:6px;padding:6px 10px;background:var(--ui-bg,#fff)}
.tabs button{cursor:pointer}.tabs button[aria-pressed="true"]{background:var(--ui-primary,#2563eb);color:var(--ui-text-inverted,#fff)}
.catalog input{width:115px;font-size:14px}.catalog table{border-collapse:collapse;width:100%;margin-top:12px}
.catalog td,.catalog th{padding:5px 8px;border-bottom:1px solid var(--ui-border,#cbd5e1);text-align:left}
.catalog th,.active{background:var(--ui-bg-elevated,#f3f7fc)}
.catalog th{position:sticky;top:-14px;z-index:1}
</style>
