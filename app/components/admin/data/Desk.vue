<script setup lang="ts">
import {computed,ref,shallowRef,onMounted,onBeforeUnmount,watch,toRaw} from 'vue'
import PairLinks from './PairLinks.vue'
import UnitScan from './UnitScan.vue'
import MergeWindow from '../../lab/duplicates/MergeWindow.vue'
import {useReviewFeedback} from '../../lab/reviewed-documents/reviewFeedback'
import {compare,prepare,dictionary} from '~~/shared/data-admin/matcher'
import {letters} from '~~/shared/data-admin/words'
import {defaults,formatId,pairId,type Source,type Card,type Rule,type Ignore,type Snapshot,type Result,type Update,type Options} from '~~/shared/data-admin/types'
import type {Directory} from '~~/shared/lab-duplicates'

const {notify}=useReviewFeedback()
const tabs=['Поиск дублей','Словарь сокращений','Исключения','По подразделению']
const icons=['lucide:copy-check','lucide:book-open','lucide:list-filter','lucide:layers']
const tab=ref(0),sources=shallowRef<Source[]>([]),scope=ref('objects')
const source=computed(()=>sources.value.find(s=>s.key===scope.value))
const units=computed(()=>[...new Set(sources.value.map(s=>s.unit))])
const options=ref<Options>({...defaults})
const snapshot=shallowRef<Snapshot|null>(null),report=shallowRef<Result|null>(null)
const cards=computed(()=>snapshot.value?.cards||[])
const index=computed(()=>new Map(cards.value.map(c=>[c.id,c])))
const excluded=computed(()=>snapshot.value?.exclusions||[])
const loading=ref(false),running=ref(false),saving=ref(false),error=ref(''),progress=ref(0),status=ref('')
const query=ref(''),page=ref(0),cursor=ref(0),manual=ref(false),chosen=ref<string[]>([])
const first=ref(''),second=ref(''),confirmSkip=ref(false)
const review=shallowRef<{kind:Directory;cards:Card[]}|null>(null)
let changed=false,generation=0,worker:Worker|undefined,controller:AbortController|undefined
let timer:ReturnType<typeof setTimeout>|undefined
let disposed=false
const api='/api/admin/data/'
function message(e:unknown){
  const err=e as {data?:{data?:{message?:string};message?:string};statusCode?:number}
  if(err.statusCode===401||err.statusCode===403){snapshot.value=null;report.value=null;sources.value=[]}
  error.value=err.data?.data?.message||err.data?.message||'Операция не завершена. Обновите данные и повторите попытку.'
  notify('Администрирование данных',error.value,'error')
}
function cancel(){
  ++generation;controller?.abort();worker?.terminate();worker=undefined;clearTimeout(timer)
  running.value=loading.value=false
}
function reset(){
  cursor.value=page.value=0;chosen.value=[];manual.value=false;query.value=''
  confirmSkip.value=false;first.value=second.value=''
}
async function load(){
  cancel();reset();resetRule();error.value='';report.value=null;snapshot.value=null
  const rev=generation
  loading.value=true;controller=new AbortController()
  try{
    const config={signal:controller.signal,retry:0 as const}
    if(!sources.value.length){
      const list=await $fetch<Source[]>(api+'sources',config)
      if(rev!==generation)return
      sources.value=list
    }
    const data=await $fetch<Snapshot>(api+'list',{...config,query:{scope:scope.value}})
    if(rev!==generation)return
    snapshot.value=data
    loading.value=false
    start()
  }catch(e){if(rev===generation)message(e)}
  finally{if(rev===generation)loading.value=false}
}
function start(){
  if(!snapshot.value||!source.value)return
  cancel();report.value=null;error.value='';reset()
  const rev=generation
  running.value=true;progress.value=0;status.value='Запуск поиска'
  try{
    worker=new Worker(new URL('./compare.worker.ts',import.meta.url),{type:'module'})
    worker.onmessage=({data}:MessageEvent<Update>)=>{
      if(rev!==generation)return
      if('progress' in data){progress.value=data.progress;status.value=data.status;return}
      if('result' in data)report.value=data.result
      else error.value=data.error
      cancel()
    }
    worker.onerror=()=>{if(rev===generation){error.value='Не удалось выполнить фоновый поиск. Обновите страницу.';cancel()}}
    worker.postMessage({...snapshot.value,kind:source.value.kind,options:toRaw(options.value)})
  }catch{error.value='Браузер не запустил фоновый поиск.';cancel()}
}
function openSource(key:string){
  tab.value=0
  if(scope.value===key)void load()
  else scope.value=key
}
function switchUnit(unit:string){
  const item=sources.value.find(s=>s.unit===unit)
  if(item)scope.value=item.key
}
function switchEntity(label:string){
  const item=sources.value.find(s=>s.unit===source.value?.unit&&s.label===label)
  if(item)scope.value=item.key
}
const entities=computed(()=>[...new Set(sources.value.filter(s=>s.unit===source.value?.unit).map(s=>s.label))])
const fields=computed(()=>sources.value.filter(s=>s.unit===source.value?.unit&&s.label===source.value?.label))
const q=computed(()=>letters(query.value))
const byText=(c:Card)=>!q.value||letters([c.id,c.name,c.detail,...c.aliases].join(' ')).includes(q.value)
const visible=computed(()=>q.value?cards.value.filter(byText):cards.value)
const filtered=computed(()=>!q.value?report.value?.groups||[]:(report.value?.groups||[]).filter(g=>g.ids.some(id=>byText(index.value.get(id)!))))
const total=computed(()=>manual.value?visible.value.length:filtered.value.length)
const size=60
const part=computed(()=>page.value*size)
const selectedGroup=computed(()=>filtered.value[cursor.value])
const ids=computed(()=>manual.value?chosen.value:selectedGroup.value?.ids||[])
const members=computed(()=>ids.value.map(id=>index.value.get(id)!).filter(Boolean))
const left=computed(()=>index.value.get(first.value)),right=computed(()=>index.value.get(second.value))
const match=computed(()=>{
  if(!left.value||!right.value||!source.value||!snapshot.value)return
  const k=source.value.kind,o={...options.value,mode:'all' as const},dict=dictionary(snapshot.value.rules)
  return compare(prepare(left.value,k,dict,o),prepare(right.value,k,dict,o),k,o)
})
const skip=computed(()=>excluded.value.find(e=>pairId(e.a,e.b)===pairId(first.value,second.value)))
function explain(id:string,other:string){
  if(!snapshot.value||!source.value)return ''
  const dict=dictionary(snapshot.value.rules),profile=source.value.kind,o=options.value
  const a=prepare(index.value.get(id)!,profile,dict,o),b=prepare(index.value.get(other)!,profile,dict,o)
  const m=compare(a,b,profile,o)
  return [...m.differences,...m.why,...m.common].join('\n')
}
function tooltip(e:MouseEvent,ids:string[]){
  if(ids.length>1)(e.currentTarget as HTMLElement).title=explain(ids[0]!,ids[1]!)
}
const count=computed(()=>new Set(report.value?.groups.flatMap(g=>g.ids)).size)
const cardName=(id:string)=>index.value.get(id)?.name||'Карточка недоступна'
function select(i:number){cursor.value=i}
function flip(id:string){
  chosen.value=chosen.value.includes(id)?chosen.value.filter(v=>v!==id):[...chosen.value,id]
}
function setPage(delta:number){page.value+=delta;if(!manual.value)cursor.value=part.value}
function openMerge(all:boolean){
  if(!source.value?.merge)return
  changed=false
  review.value={kind:source.value.merge,cards:all?[]:members.value}
}
function markChanged(){changed=true}
function closeMerge(){review.value=null;if(changed)void load()}
function pieces(s:string,other:string){
  const counter=new Map<string,number>()
  for(const w of letters(other).match(/[\p{L}\p{N}]+/gu)||[])counter.set(w,(counter.get(w)||0)+1)
  return s.split(/([\p{L}\p{N}]+)/gu).filter(Boolean).map(text=>{
    const key=letters(text),n=counter.get(key)||0
    if(n)counter.set(key,n-1)
    return {text,diff:!n&&/[\p{L}\p{N}]/u.test(text)}
  })
}
const stamp=(iso:string)=>new Intl.DateTimeFormat('ru-RU',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Moscow'}).format(new Date(iso))
const editing=ref<Rule|null>(null),term=ref(''),expansion=ref(''),globalRule=ref(false)
function resetRule(){editing.value=null;term.value=expansion.value='';globalRule.value=false}
function edit(r:Rule){editing.value=r;term.value=r.term;expansion.value=r.expansion;globalRule.value=r.scope==='*'}
async function save(body:Record<string,unknown>,label:string){
  if(saving.value||loading.value)return
  saving.value=true;error.value=''
  try{
    const r=await $fetch<{auditId:number}>(api+'change',{method:'POST',headers:{'x-space-merge':'1'},body,retry:0})
    if(disposed)return
    notify(label,'Журнал № '+r.auditId)
    await load()
  }catch(e){if(!disposed)message(e)}
  finally{saving.value=false;confirmSkip.value=false}
}
function saveRule(){
  if(globalRule.value&&!window.confirm('Применить это правило ко всем подразделениям?'))return
  void save({op:'rule',scope:globalRule.value?'*':scope.value,term:term.value,expansion:expansion.value,
    id:editing.value?.id,revision:editing.value?.revision},'Сокращение сохранено')
}
function remove(r:Rule){
  if(window.confirm('Удалить «'+r.term+'» '+(r.scope==='*'?'для всех подразделений':'для этого поля')+'?'))
    void save({...r,op:'remove'},'Правило удалено')
}
function ignore(){
  if(!first.value||!second.value||first.value===second.value||!confirmSkip.value)return
  const [a,b]=[first.value,second.value].sort() as [string,string]
  void save({op:'exclude',scope:scope.value,a,b,first:index.value.get(a)?.version,second:index.value.get(b)?.version,
    revision:skip.value?.revision},'Пара исключена из поиска')
}
function restore(e:Ignore){
  void save({op:'restore',scope:scope.value,id:e.id,revision:e.revision},'Исключение отменено')
}
watch(scope,()=>{
  if(tab.value===3){cancel();snapshot.value=null;report.value=null;reset();resetRule();error.value='';return}
  void load()
})
watch(tab,(value,old)=>{
  if(value===3){cancel();snapshot.value=null;report.value=null;reset();resetRule()}
  else if(old===3&&!snapshot.value&&!loading.value)void load()
},{flush:'post'})
watch(options,()=>{
  if(!snapshot.value||loading.value)return
  cancel();report.value=null;reset()
  timer=setTimeout(start,250)
},{deep:true})
watch([query,manual],()=>{page.value=cursor.value=0})
watch(ids,values=>{
  first.value=values[0]||'';second.value=values[1]||''
},{immediate:true})
watch([first,second,tab],()=>{confirmSkip.value=false},{flush:'sync'})
onMounted(load)
onBeforeUnmount(()=>{disposed=true;cancel()})
</script>
<template>
  <main class="desk">
    <header>
      <h1><Icon name="lucide:database" size="21"/>Администрирование данных</h1>
      <nav aria-label="Администрирование данных">
        <button v-for="(label,i) in tabs" :key="label" :aria-pressed="i===tab" :disabled="saving||(i===3&&!source)" @click="tab=i">
          <Icon :name="icons[i]!" size="16"/>{{label}}<b v-if="i===2">{{excluded.length}}</b>
        </button>
      </nav>
      <button v-if="tab!==3" class="btn reload" :disabled="saving||loading" @click="load"><Icon name="lucide:refresh-cw"/>Обновить</button>
    </header>
    <div class="controls">
      <label>Подразделение<select :value="source?.unit" :disabled="saving" @change="switchUnit(($event.target as HTMLSelectElement).value)">
        <option v-for="u in units" :key="u">{{u}}</option></select></label>
      <label v-if="tab!==3">Сущность<select :value="source?.label" :disabled="saving" @change="switchEntity(($event.target as HTMLSelectElement).value)">
        <option v-for="u in entities" :key="u">{{u}}</option></select></label>
      <label v-if="tab!==3">Поле сравнения<select v-model="scope" :disabled="saving||fields.length<2"><option v-for="s in fields" :key="s.key" :value="s.key">{{s.field}}</option></select></label>
      <template v-if="tab===0">
        <label>Режим поиска<select v-model="options.mode"><option value="all">Все совпадения</option><option value="exact">Точные совпадения</option><option value="similar">Похожие названия</option></select></label>
        <label v-if="options.mode!=='exact'" class="slider">Сходство от {{options.threshold}}%
          <input v-model.number="options.threshold" type="range" min="60" max="99" step="1" aria-label="Минимальное сходство"/>
        </label>
        <button v-if="running||loading" class="btn" :disabled="saving" @click="cancel">Остановить</button>
        <button v-else class="btn primary" :disabled="saving" @click="snapshot?start():load()"><Icon name="lucide:search"/>Проверить</button>
      </template>
    </div>
    <div v-if="tab===0" class="filters">
      <template v-if="options.mode!=='exact'">
        <label><input type="checkbox" v-model="options.abbreviations"/>Сокращения</label>
        <label><input type="checkbox" v-model="options.typos"/>Опечатки</label>
        <label><input type="checkbox" v-model="options.reorder"/>Перестановка слов</label>
        <label><input type="checkbox" v-model="options.partial"/>Частичное совпадение</label>
      </template>
      <label><input type="checkbox" v-model="options.conflicts"/>Показать противоречия</label>
      <button class="link" @click="options={...defaults}">Сбросить</button>
      <button v-if="source?.merge" class="link end" :disabled="!snapshot||saving" @click="openMerge(true)">Ручное слияние УЛК</button>
      <small v-else-if="source" class="end">Для этой сущности доступны поиск и сравнение</small>
    </div>
    <div v-if="error" class="alert" role="alert">{{error}}</div>
    <UnitScan v-if="tab===3&&source" :key="source.unit" :sources="sources" :unit="source.unit" :options="options" @open="openSource"/>
    <div v-else-if="loading" class="empty" role="status">Загрузка справочника…</div>
    <div v-else-if="!snapshot" class="empty">Для повторной загрузки нажмите «Обновить».</div>
    <template v-else-if="tab===0">
      <div v-if="running" class="empty" role="status"><b>{{status}} · {{progress}}%</b><progress max="100" :value="progress"/></div>
      <div v-else-if="!report" class="empty">Нажмите «Проверить», чтобы запустить поиск.</div>
      <template v-else>
        <div class="summary" role="status">
          <span>Проверено <b>{{cards.length}}</b></span>
          <span>Групп <b>{{report.groups.length}}</b></span>
          <span>Записей в группах <b>{{count}}</b></span>
          <span v-if="report.hidden">Скрыто пар с противоречиями <b>{{report.hidden}}</b></span>
          <span v-if="report.shortlist&&options.mode!=='exact'" class="hint" title="Для похожих названий проверяется до 64 ближайших кандидатов из индекса на запись. Точные совпадения проверяются полностью.">Предварительный отбор похожих пар</span>
        </div>
        <div class="columns">
          <section>
            <div class="toggle">
              <button :aria-pressed="!manual" @click="manual=false">Группы <b>{{report.groups.length}}</b></button>
              <button :aria-pressed="manual" @click="manual=true">Все записи <b>{{cards.length}}</b></button>
            </div>
            <div class="pad"><input type="search" aria-label="Поиск по списку" placeholder="Название или ID" v-model="query"/></div>
            <p v-if="manual" class="muted pad">Выберите карточки для ручного сравнения.</p>
            <div :key="String(manual)+page+query" class="scroll">
              <template v-if="manual">
                <label v-for="c in visible.slice(part,part+size)" :key="c.id" class="pick">
                  <input type="checkbox" :checked="chosen.includes(c.id)" @change="flip(c.id)"/>
                  <span>{{c.name||'Без названия'}}<small>{{formatId(c.id)}} · {{c.detail}}</small></span>
                </label>
              </template>
              <template v-else>
                <button v-for="(g,i) in filtered.slice(part,part+size)" :key="i" class="group" :aria-pressed="cursor===part+i" @click="select(part+i)">
                  <span class="percent" @mouseenter="tooltip($event,g.ids)" :class="{warn:g.conflict,high:g.score>=95&&!g.conflict}">{{g.score}}%</span>
                  <strong>{{g.label}}</strong><small>{{g.conflict?'Противоречия':g.exact?'Точное совпадение':'Похожие названия'}} · {{g.ids.length}} шт.</small>
                </button>
              </template>
              <p v-if="!total" class="empty">{{query?'Нет совпадений по запросу':manual?'Список пуст':'Групп с такими условиями нет'}}</p>
            </div>
            <div class="foot" v-if="total>size">
              <button class="link" :disabled="!page" @click="setPage(-1)">Назад</button>
              {{part+1}}–{{Math.min(total,part+size)}} из {{total}}
              <button class="link" :disabled="part+size>=total" @click="setPage(1)">Далее</button>
            </div>
          </section>
          <section>
            <h2><Icon name="lucide:layers"/>Карточки <b>{{members.length}}</b><button v-if="manual&&chosen.length" class="link end" @click="chosen=[]">Очистить</button></h2>
            <p v-if="members.length>2" class="muted pad">«А» и «Б» выбирают пару для сравнения. Оценка группы равна наименьшему сходству её пар.</p>
            <div class="scroll" :key="manual?'manual':cursor+':'+query">
              <article v-for="m in members" :key="m.id" :class="{chosen:m.id===first||m.id===second}">
                <div class="meta">
                  <small>{{formatId(m.id)}} <em v-if="!m.active">· Неактивна</em></small>
                  <button :aria-label="'Первая карточка '+m.id" :aria-pressed="first===m.id" @click="if(m.id===second)second=first;first=m.id">А</button>
                  <button :aria-label="'Вторая карточка '+m.id" :aria-pressed="second===m.id" @click="if(m.id===first)first=second;second=m.id">Б</button>
                </div>
                <strong>{{m.name||'Без названия'}}</strong>
                <small v-if="m.detail">{{m.detail}}</small>
                <small v-for="alias in m.aliases.filter(v=>v!==m.detail)" :key="alias">{{alias}}</small>
                <small v-for="(val,key) in m.pins" :key="key">{{key}} · {{val}}</small>
              </article>
              <div class="empty" v-if="!members.length">{{manual?'Отметьте записи слева':'Можно сравнить записи вручную'}}
                <button class="link" v-if="!manual" @click="manual=true">Все записи</button>
              </div>
            </div>
            <div v-if="source?.merge" class="foot">
              <button class="btn primary" :disabled="members.length<2||saving" @click="openMerge(false)"><Icon name="lucide:network"/>Проверить связи группы · {{members.length}}</button>
            </div>
          </section>
          <section>
            <h2><Icon name="lucide:git-compare"/>Сравнение пары
              <span v-if="match" class="percent end" :title="[...match.differences,...match.why,...match.common].join('\n')" :class="{warn:match.differences.length,high:match.score>=95&&!match.differences.length}">{{match.score}}%</span>
            </h2>
            <div v-if="!match" class="empty">Выберите две карточки, чтобы увидеть совпадения и различия.</div>
            <template v-else>
              <div class="scroll pair">
                <div v-if="match.differences.length" class="alert">
                  <strong>Обнаружены противоречия</strong>
                  <div v-for="s in match.differences" :key="s">{{s}}</div>
                </div>
                <div v-for="(value,i) in [match.left,match.right]" :key="i" class="diff">
                  <small>{{i?'Б':'А'}} · {{formatId(i?second:first)}}</small>
                  <span v-for="(t,j) in pieces(value,i?match.left:match.right)" :key="j" :class="{mark:t.diff}">{{t.text}}</span>
                </div>
                <PairLinks v-if="source&&left&&right" :key="JSON.stringify([scope,first,second])" :source="source" :left="left" :right="right"/>
                <div class="evidence">
                  <strong>Что совпало</strong>
                  <p v-for="(r,i) in [...match.why,...match.common]" :key="i"><Icon name="lucide:check"/>{{r}}</p>
                  <p v-if="!match.score">Убедительных совпадений в названиях нет.</p>
                  <small>Подсвечены различия в написании. Процент показывает сходство текста. {{source?.merge?'Перед слиянием проверьте связи всех выбранных карточек.':'Совпадение названия требует ручной проверки.'}}</small>
                </div>
              </div>
              <div class="foot decision">
                <template v-if="skip&&!skip.stale">Пара исключена <button class="link" @click="tab=2">Посмотреть решение</button></template>
                <template v-else-if="confirmSkip">
                  <p>Скрыть только эту пару в поле «{{source?.field}}» для всех администраторов? Решение можно отменить.</p>
                  <button class="btn" @click="confirmSkip=false" :disabled="saving">Отмена</button>
                  <button class="btn primary" :disabled="saving" @click="ignore">Исключить пару</button>
                </template>
                <button v-else class="btn" :disabled="saving" @click="confirmSkip=true">Не является дублем</button>
              </div>
            </template>
          </section>
        </div>
      </template>
    </template>
    <section v-else-if="tab===1" class="library">
      <h2>Сокращения и расшифровки <b>{{snapshot.rules.length}}</b></h2>
      <p class="muted pad">Правила для выбранного поля имеют приоритет над общими. Сокращения раскрываются целыми словами один раз. Номера договоров и ФИО сверяются без словаря.</p>
      <form @submit.prevent="saveRule">
        <label>Сокращение<input v-model="term" required maxlength="64" placeholder="Например, АБЗ"/></label>
        <label>Расшифровка<input v-model="expansion" required maxlength="180" placeholder="Асфальтобетонный завод"/></label>
        <label>Применять<select v-model="globalRule" :disabled="!!editing"><option :value="false">Только это поле</option><option :value="true">Все подразделения</option></select></label>
        <button class="btn primary" :disabled="saving">{{editing?'Сохранить':'Добавить'}}</button>
        <button v-if="editing" type="button" class="link" @click="resetRule">Отмена</button>
      </form>
      <div class="scroll">
        <div class="record" v-for="r in snapshot.rules" :key="r.id">
          <strong>{{r.term}}</strong><span>{{r.expansion}}</span><small>{{r.scope==='*'?'Общее правило':source?.label+' · '+source?.field}}</small>
          <button class="link" :disabled="saving" @click="edit(r)">Изменить</button>
          <button class="link" :disabled="saving" @click="remove(r)">Удалить</button>
        </div>
      </div>
    </section>
    <section v-else class="library">
      <h2>Исключённые пары <b>{{excluded.length}}</b></h2>
      <p class="muted pad">Показаны решения по выбранному полю. При изменении сравниваемых данных исключение перестаёт действовать. Время московское.</p>
      <div class="scroll">
        <div class="record exclusions" v-for="e in excluded" :key="e.id">
          <span v-for="id in [e.a,e.b]" :key="id"><small>{{formatId(id)}}</small>{{cardName(id)}}</span>
          <span>{{e.login}}<small>{{stamp(e.changedAt)}}</small></span>
          <span :class="{warn:e.stale}">{{e.stale?'Устарело':'Действует'}}</span>
          <button class="link" :disabled="saving" @click="restore(e)">Отменить исключение</button>
        </div>
        <p v-if="!excluded.length" class="empty">Исключений для этого поля пока нет</p>
      </div>
    </section>
    <MergeWindow v-if="review" :initial="review" @merged="markChanged" @close="closeMerge"/>
  </main>
</template>
<style scoped>
.desk{--paper:var(--space-erg-panel,var(--ui-bg));--soft:var(--space-erg-raised,var(--ui-bg-elevated));--ink:var(--space-erg-text,var(--ui-text-highlighted));--line:var(--space-erg-line,var(--ui-border));--blue:var(--ui-primary);--quiet:var(--space-erg-muted,var(--ui-text-muted));--tint:color-mix(in srgb,var(--blue) 8%,var(--paper));--amber:light-dark(#97520a,#ffcd80);width:100%;height:100%;padding:12px;display:flex;flex-direction:column;gap:10px;color:var(--ink);font:inherit;font-size:13px;line-height:1.45;min-height:0;overflow:auto;background:var(--soft)}
.desk *{min-width:0;box-sizing:border-box}
header,h1,h2,nav,button,form,.filters,.filters label,.controls,.summary,.meta,.toggle,.foot,.pick,.evidence p{display:flex;align-items:center;gap:8px}
header,section,.controls,.filters,.summary{border:1px solid var(--line);background:var(--paper);border-radius:10px}
header,.controls,form,.filters,.summary{flex-wrap:wrap;gap:14px;padding:11px 15px;flex:none}
h1,h2,strong,b{font-weight:650}
h1{font-size:18px;margin-right:12px}
h1>:first-child,h2>:first-child{color:var(--blue)}
h2{font-size:15px;padding:14px;border-bottom:1px solid var(--line)}
h2 b,button b{border-radius:8px;padding:1px 7px;background:var(--tint);color:var(--blue);font-size:12px}
nav{flex-wrap:wrap;gap:4px}
button{color:inherit;justify-content:center;font-weight:550;cursor:pointer}
button:disabled{opacity:.52;cursor:default}
nav button,.btn,.toggle button,.meta button{padding:7px 11px;border:1px solid transparent;border-radius:6px;min-height:32px}
.btn,.meta button{border-color:var(--line);background:var(--paper)}
button:not(:disabled):hover{background:var(--soft)}
nav button[aria-pressed=true],.toggle button[aria-pressed=true],.meta button[aria-pressed=true]{color:var(--blue);background:var(--tint);border-color:color-mix(in srgb,var(--blue) 30%,var(--line))}
.btn.primary{background:var(--blue);color:var(--ui-bg);border-color:var(--blue)}
.btn.primary:not(:disabled):hover{background:color-mix(in srgb,var(--blue) 90%,black)}
.link{color:var(--blue);padding:4px}
.end,.reload{margin-left:auto}
.controls,form{align-items:flex-end}
.controls label,form label{display:grid;flex:1 1 140px;gap:5px;font-weight:550;font-size:12px}
.controls label:nth-child(2),form label:nth-child(2){flex:1.5 1 190px}
select,input:not([type=checkbox],[type=range]){min-height:34px;border:1px solid var(--line);color:var(--ink);background:var(--paper);border-radius:6px;padding:6px 9px;font-size:13px;font-weight:400;width:100%}
input{accent-color:var(--blue)}
input[type=range]{height:34px}
:focus-visible{outline:2px solid var(--blue);outline-offset:-2px}
.filters{margin-top:-11px;border-radius:0 0 10px 10px;padding-block:8px}
.summary{border:none;background:none;padding:0 4px;color:var(--quiet);font-size:12px}
.summary b{color:var(--ink)}
.hint{cursor:help;text-decoration:underline dotted}
.columns{display:grid;gap:10px;min-height:360px;flex:1;grid-template-columns:minmax(245px,29fr) minmax(260px,35fr) minmax(265px,36fr)}
section,.empty{display:flex;flex-direction:column;min-height:0;overflow:hidden}
section>*:not(.scroll){flex:none}
.scroll{overflow:auto;flex:1;min-height:0;overscroll-behavior:contain;scrollbar-gutter:stable}
.empty{justify-content:center;align-items:center;text-align:center;color:var(--quiet);padding:28px;gap:10px;flex:1}
.toggle{margin:9px 12px 0}
.toggle button{flex:1;padding:5px}
.pad{padding:9px 13px}
small,.muted{display:block;font-size:12px;font-weight:400;color:var(--quiet)}
article,.pick,.group,.record,.diff,.alert,.evidence,.meta{overflow-wrap:anywhere}
.pick,.group,.record,form{padding:12px 14px;border-bottom:1px solid var(--line)}
.pick{cursor:pointer}
.pick input{flex:none}
.group{width:100%;display:grid;grid-template-columns:1fr auto;gap:5px;text-align:left;align-items:start}
.group .percent{grid-column:2;grid-row:1}
.group[aria-pressed=true]{background:var(--tint);box-shadow:inset 3px 0 var(--blue)}
.group small{grid-column:1/-1}
.percent,.mark,.alert,.warn{background:color-mix(in srgb,#e9a024 13%,var(--paper));color:var(--amber);padding:2px 6px;border-radius:5px;font-size:12px;font-weight:600}
.high{background:color-mix(in srgb,#10b981 12%,var(--paper));color:light-dark(#047450,#66e9ad)}
.warn,.alert{color:light-dark(#ad3b27,#ffaf9e);background:color-mix(in srgb,#f25537 10%,var(--paper))}
.alert{padding:10px 12px;overflow:auto;max-height:140px}
.meta small{margin-right:auto}
.meta button{padding:1px 8px;min-height:25px}
article,.diff,.evidence{display:grid;gap:6px;margin:10px 12px;border:1px solid var(--line);padding:12px;border-radius:8px}
article{content-visibility:auto;contain-intrinsic-size:auto 104px}
article.chosen{border-color:color-mix(in srgb,var(--blue) 38%,var(--line));background:var(--tint)}
.pair .alert{margin:10px 12px;max-height:none}
.diff{display:block;font-size:14px}
.diff small{margin-bottom:6px}
.mark{font-size:inherit;padding:1px 2px}
.evidence{border:none;background:var(--soft);gap:8px}
.evidence p>:first-child{color:var(--blue);flex:none}
.foot{justify-content:space-between;border-top:1px solid var(--line);padding:10px 12px;flex-wrap:wrap}
.foot .primary:only-child{width:100%}
.library{flex:1;min-height:300px}
.record{display:grid;grid-template-columns:1fr 2fr 1fr auto auto;align-items:center;gap:15px}
.exclusions{grid-template-columns:1fr 1fr 150px 95px auto}
.record:nth-child(even){background:var(--soft)}
@media(max-width:900px){
  .desk{height:100%;padding:6px}
  .columns{grid-template-columns:1fr;flex:none}
  .columns section{height:54vh;min-height:360px}
  header,.controls,.filters,.summary,form{padding:9px;gap:9px}
  .library{min-height:74vh}
  .record{grid-template-columns:1fr 1fr;gap:7px}
  .reload,.filters .end{margin-left:0}
}
</style>
