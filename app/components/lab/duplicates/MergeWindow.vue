<script setup lang="ts">
import {computed,ref,shallowRef,onMounted,onBeforeUnmount,watch} from 'vue'
import {directories,entryCode,phrase,matches,duplicateGroups,filterGroups,maxEntries,normalizedName,type Directory,type Selection,type Decision,
  type Entry,type DuplicateGroup,type Preview,type Conflict} from '~~/shared/lab-duplicates'
import ReviewDialogHead from '../reviewed-documents/ReviewDialogHead.vue'
import {useReviewFeedback} from '../reviewed-documents/reviewFeedback'

const props=defineProps<{initial?:{kind:Directory;cards:Array<{id:string;name:string;active:boolean;detail:string;aliases:string[]}>}}>()
const emit=defineEmits<{close:[];merged:[]}>()
let firstLoad=true
const {notify}=useReviewFeedback()
const base='/api/lab/duplicates/'
const headers={'x-space-merge':'1'}
const kind=ref<Directory>(props.initial?.kind||'objects'),expanded=ref(false),loading=ref(false),checking=ref(false),working=ref(false)
const error=ref(''),receipt=ref(''),jump=ref(''),list=ref<HTMLElement>()
const entries=shallowRef<Entry[]>([]),anchor=ref<number|null>(null),target=ref<number|null>(null)
const manual=ref<number[]>([]),checked=ref<number[]>([]),tab=ref(''),detailSearch=ref('')
const draft=ref<Record<number,Decision>>({}),dirty=ref(false),plan=shallowRef<Preview|null>(null)
const confirmOpen=ref(false),accepted=ref(false),confirmation=ref('')
const map=computed(()=>new Map(entries.value.map(r=>[r.id,r])))
const original=computed(()=>anchor.value==null?null:map.value.get(anchor.value))
const final=computed(()=>target.value==null?null:map.value.get(target.value))
const groupMode=ref(true),groupQuery=ref('')
const activeGroup=shallowRef<DuplicateGroup|null>(null)
const groups=computed(()=>duplicateGroups(entries.value,kind.value))
const foundCount=computed(()=>new Set(groups.value.flatMap(g=>g.entries.map(e=>e.id))).size)
const shownGroups=computed(()=>filterGroups(groups.value,groupQuery.value))
const groupHidden=computed(()=>!!activeGroup.value&&!!groupQuery.value&&!shownGroups.value.includes(activeGroup.value))
watch(groupQuery,()=>{
  // A search can move an empty comparison, never discard a choice already under review.
  if(groupMode.value&&!anchor.value&&!checked.value.length&&!manual.value.length&&(!activeGroup.value||groupHidden.value))
    activeGroup.value=shownGroups.value[0]??null
})
const comparing=computed(()=>!!(original.value||activeGroup.value))
const automatic=computed(()=>{
  if(activeGroup.value)return new Map(activeGroup.value.entries.map(e=>[e.id,'В группе'] as const))
  return original.value?matches(entries.value,original.value,kind.value):new Map<number,string>()
})
const candidates=computed(()=>[...new Set([...(anchor.value?[anchor.value]:[]),...manual.value,...automatic.value.keys()])]
  .map(i=>map.value.get(i)!).filter(Boolean))
const picked=computed(()=>candidates.value.filter(e=>e.id===anchor.value||checked.value.includes(e.id)))
const selected=computed(()=>picked.value.map(e=>e.id))
const sections=computed(()=>plan.value?.sections||[])
const current=computed(()=>sections.value.find(s=>s.name===tab.value))
const details=computed(()=>{
  const q=normalizedName(detailSearch.value)
  return (current.value?.rows||[]).filter(r=>!q||normalizedName(r.label+' '+r.description+' '+r.source).includes(q))
})
// A group has no mandatory card. Supply an anchor only after two explicit choices.
const selection=computed<Selection|null>(()=>{
  const first=anchor.value??checked.value[0]
  if(first==null||selected.value.length<2)return null
  return {kind:kind.value,anchor:first,target:target.value??first,ids:selected.value,
    decisions:Object.values(draft.value).map(d=>({...d}))}
})
const ready=computed(()=>!!(plan.value?.token&&final.value&&selection.value)&&!dirty.value&&!checking.value&&!error.value&&!working.value)
const title=(i:number)=>entryCode(i)+' · '+(map.value.get(i)?.name||'')
const hits=computed(()=>{
  const q=normalizedName(jump.value)
  return q?entries.value.filter(r=>normalizedName([r.id,r.name,r.detail,...(r.aliases||[])].join(' ')).includes(q)):[]
})
const cursor=ref(-1)
let request=0,controller:AbortController|undefined
function invalidate(){
  ++request
  controller?.abort()
  checking.value=false
  confirmOpen.value=false
  accepted.value=false
  confirmation.value=''
}
function reset(){
  invalidate()
  activeGroup.value=null;target.value=null;anchor.value=null;manual.value=[];checked.value=[]
  plan.value=null;draft.value={};dirty.value=false;tab.value='';detailSearch.value='';error.value=''
}
function failure(e:unknown){
  const err=e as {data?:{data?:{message?:string};message?:string};statusCode?:number}
  if(err.statusCode===401||err.statusCode===403){entries.value=[];reset()}
  error.value=err.data?.data?.message||err.data?.message||'Нет ответа от сервера. Обновите список и проверьте журнал.'
  notify('Справочники УЛК',error.value,'error')
}
async function load(){
  reset();entries.value=[];jump.value='';groupQuery.value='';groupMode.value=true;loading.value=true
  const rev=request
  controller=new AbortController()
  try{
    const data=await $fetch<Entry[]>(base+'list',{query:{kind:kind.value},signal:controller.signal,retry:0})
    if(rev!==request)return
    const byName=new Intl.Collator('ru',{numeric:true})
    entries.value=data.sort((a,b)=>byName.compare(a.name,b.name)||a.id-b.id)
    if(props.initial){
      groupMode.value=false
      if(firstLoad&&props.initial.cards.length){
        const subset=props.initial.cards.map(r=>map.value.get(Number(r.id)))
        if(subset.some((row,i)=>{
          const expected=props.initial!.cards[i]!
          return !row||row.name!==expected.name||row.active!==expected.active||(row.detail||'')!==expected.detail||
            (kind.value==='organizations'&&JSON.stringify(row.aliases||[])!==JSON.stringify(expected.aliases))
        })){
          entries.value=[]
          error.value='Карточки изменились. Закройте окно и обновите поиск.'
        }else activeGroup.value={id:'review',entries:subset as Entry[],names:[],reason:'Из результатов поиска. Сверьте карточки перед выбором.'}
      }
      firstLoad=false
    }else activeGroup.value=groups.value[0]??null
  }catch(e){if(rev===request)failure(e)}
  finally{if(rev===request)loading.value=false}
}
function locate(){
  if(!hits.value.length)return
  cursor.value=(cursor.value+1)%hits.value.length
  const id=hits.value[cursor.value]!.id
  list.value?.querySelector<HTMLElement>('[data-entry="'+id+'"]')?.scrollIntoView({block:'center',behavior:'instant'})
}
watch(jump,()=>{cursor.value=-1;locate()})
watch(kind,()=>{receipt.value='';void load()})
onMounted(load)
onBeforeUnmount(invalidate)
function mayReplace(){
  return !(checked.value.length||manual.value.length)||window.confirm('Сбросить отмеченные карточки и решения по местам отбора?')
}
function compareGroup(group:DuplicateGroup){
  if(group===activeGroup.value||!mayReplace())return
  reset()
  activeGroup.value=group
}
function start(r:Entry){
  if(r.id===anchor.value)return
  if(!mayReplace())return
  reset();receipt.value='';anchor.value=r.id
}
function add(id:number){
  if(!comparing.value||id===anchor.value||manual.value.includes(id)||automatic.value.has(id))return
  manual.value.unshift(id)
  notify('Кандидат добавлен','Отметьте его после проверки.','info')
}
function toggle(id:number){
  if(checked.value.includes(id)){
    checked.value=checked.value.filter(i=>i!==id)
    if(target.value===id)target.value=null
  }else{
    if(picked.value.length>=maxEntries){notify('Слишком много карточек','За один раз можно объединить до '+maxEntries+' записей.','warning');return}
    checked.value.push(id)
  }
  draft.value={};void inspect()
}
function choose(id:number){
  if(!selected.value.includes(id))return
  target.value=id
  void inspect()
}
function switchTab(name:string){
  tab.value=name
  detailSearch.value=''
}
async function inspect(){
  invalidate()
  const rev=request
  const input=selection.value
  const oldTab=tab.value
  error.value='';plan.value=null;dirty.value=false
  if(!input)return
  checking.value=true;controller=new AbortController()
  try{
    const p=await $fetch<Preview>(base+'preview',{method:'POST',headers,body:input,signal:controller.signal,retry:0})
    if(rev!==request)return
    const different=p.entries.some(e=>{
      const old=map.value.get(e.id)
      return !old||e.name!==old.name||e.active!==old.active||e.detail!==old.detail||e.note!==old.note||
        JSON.stringify(e.aliases)!==JSON.stringify(old.aliases)
    })
    if(different){error.value='Карточки изменились. Обновите список и выберите их заново.';return}
    plan.value=p
    switchTab(p.conflicts.length&&p.blocks.length?'conflicts':
      p.sections.some(s=>s.name===oldTab)?oldTab:p.sections.find(s=>s.name!=='Карточки')?.name||'Карточки')
  }catch(e){if(rev===request)failure(e)}
  finally{if(rev===request)checking.value=false}
}
function update(d:Decision){
  draft.value[d.id]=d;dirty.value=true;confirmOpen.value=false
}
function unite(list:Conflict[],keep:Conflict){
  for(const r of list)update({id:r.id,keep:keep.id,name:r.name})
}
function split(list:Conflict[]){
  for(const r of list)update({id:r.id,keep:r.id,name:r.name})
}
function review(){
  if(!ready.value||!plan.value)return
  if(Date.now()>=plan.value.expires){notify('Срок проверки истёк','Выполняется новая проверка.','info');void inspect();return}
  accepted.value=false;confirmation.value='';confirmOpen.value=true
}
async function merge(){
  const input=selection.value,p=plan.value
  if(!ready.value||!input||!p||!accepted.value||!confirmOpen.value||confirmation.value.trim()!==phrase(input.target))return
  working.value=true
  try{
    const r=await $fetch<{id:number;name:string;auditId:number;documents:number;samples:number}>(base+'merge',{
      method:'POST',headers,retry:0,timeout:35000,
      body:{selection:input,accepted:true,confirmation:confirmation.value.trim(),expires:p.expires,token:p.token}
    })
    receipt.value='Объединено в '+entryCode(r.id)+' · '+r.name+'. Журнал № '+r.auditId+'. Изменено документов РРД — '+r.documents+'.'
    notify('Слияние завершено',receipt.value)
    emit('merged')
    await load()
  }catch(e){
    confirmOpen.value=false;plan.value=null;accepted.value=false;confirmation.value=''
    failure(e)
  }finally{working.value=false}
}
function close(){
  if(working.value)return
  if(confirmOpen.value){confirmOpen.value=false;return}
  emit('close')
}
</script>
<template>
  <UModal :open="true" :fullscreen="expanded" :dismissible="false" :close="false" title="Поиск и слияние дублей"
    :ui="{content:'space-lab-dialog flex flex-col overflow-hidden '+(expanded?'w-screen max-w-none h-dvh max-h-dvh':'w-[97vw] sm:max-w-[1860px] h-[94dvh] max-h-[97dvh]'),body:'min-h-0 flex-1 flex flex-col min-w-0 w-full overflow-hidden p-0 sm:p-0',header:'shrink-0',footer:'shrink-0 p-3 sm:p-3'}">
    <template #header>
      <ReviewDialogHead title="Поиск и слияние дублей" icon="lucide:combine" :expanded="expanded" :busy="working" @toggle-size="expanded=!expanded" @close="close"/>
    </template>
    <template #body>
      <div v-if="confirmOpen&&final&&plan" class="du confirmation">
        <section>
          <Icon name="lucide:triangle-alert" size="32" class="warn"/>
          <h2>Объединить выбранные записи?</h2>
          <p>Будет изменена база данных. Связи отмеченных дубликатов перейдут к итоговой карточке. Исходные дубликаты из справочника исчезнут. Отменить действие в Space нельзя.</p>
          <div class="kept"><strong>Останется {{title(final.id)}}</strong><p v-if="final.detail">{{final.detail}}</p></div>
          <strong>Будут объединены с ней</strong>
          <ul><li v-for="e in picked.filter(e=>e.id!==target)" :key="e.id">{{title(e.id)}}</li></ul>
          <p>Изменится документов РРД — {{plan.changes}}. Файлы сохранятся по прежним путям.</p>
          <div v-for="(set,i) in plan.conflicts" :key="i" class="solution">
            <div v-for="l in set" :key="l.id">Место № {{l.id}} · {{l.name}} → № {{draft[l.id]?.keep}} · {{draft[draft[l.id]?.keep||0]?.name}}</div>
          </div>
          <p v-for="w in plan.warnings" :key="w" class="warn">{{w}}</p>
          <label class="check"><input v-model="accepted" type="checkbox" :disabled="working"/> Я сверил записи и связанные данные, понимаю последствия и подтверждаю слияние.</label>
          <label>Для подтверждения введите <strong>{{phrase(final.id)}}</strong>
            <input v-model="confirmation" class="text" aria-label="Подтверждение слияния" autocomplete="off" :disabled="working"/>
          </label>
        </section>
      </div>
      <div v-else class="du">
        <div class="toolbar">
          <label>Справочник <select v-model="kind" aria-label="Справочник" :disabled="working||!!initial">
            <option v-for="(name,k) in directories" :key="k" :value="k">{{name}}</option>
          </select></label>
          <UButton size="sm" color="neutral" variant="outline" icon="lucide:refresh-cw" :disabled="working||loading" @click="load">Обновить список</UButton>
          <span class="muted">Проверка не изменяет данные</span>
          <UButton v-if="anchor||checked.length||manual.length" color="neutral" variant="ghost" size="sm" icon="lucide:rotate-ccw" @click="reset">Сбросить выбор</UButton>
        </div>
        <p v-if="receipt" role="status" class="kept">{{receipt}}</p>
        <p v-if="error" role="alert" class="err">{{error}}</p>
        <div class="columns">
          <section>
            <h3><b>1</b> Поиск дублей <small v-if="!loading&&!error">Проверено · {{entries.length}}</small></h3>
            <div v-if="!initial" class="switcher" role="group" aria-label="Режим поиска">
              <button type="button" :aria-pressed="groupMode" @click="groupMode=true">Группы <b>{{groups.length}}</b></button>
              <button type="button" :aria-pressed="!groupMode" @click="groupMode=false">Все записи <b>{{entries.length}}</b></button>
            </div>
            <p v-if="loading" role="status" class="empty">Проверяем весь справочник…</p>
            <template v-else-if="!entries.length">
              <p class="empty">{{error?'Не удалось загрузить справочник':'В справочнике нет записей'}}</p>
            </template>
            <template v-else>
              <div v-show="groupMode" class="group-pane">
                <template v-if="groups.length">
                  <div class="bar">
                    <input v-model="groupQuery" type="search" class="text" aria-label="Поиск по группам" placeholder="Название или ID карточки"/>
                    <span v-if="groupQuery" class="counter">{{shownGroups.length}}/{{groups.length}}</span>
                  </div>
                  <p class="tip" role="status">В группах {{foundCount}} из {{entries.length}} записей. {{kind==='objects'||kind==='organizations'?'Одна карточка может входить в несколько групп.':''}}</p>
                  <div class="scroll groups" :key="groupQuery">
                    <button v-for="g in shownGroups" :key="g.id" type="button" class="group-row" :data-group="g.id"
                      :aria-pressed="g===activeGroup" @click="compareGroup(g)">
                      <strong>{{g.names[0]}}</strong>
                      <b class="tag" :aria-label="'Карточек в группе '+g.entries.length">{{g.entries.length}}</b>
                      <span class="muted">{{g.reason}}</span>
                      <span class="ids">{{g.entries.slice(0,4).map(e=>entryCode(e.id)).join(' · ')}}{{g.entries.length>4?' · ещё '+(g.entries.length-4):''}}</span>
                    </button>
                    <p v-if="!shownGroups.length" class="empty">Таких групп нет
                      <button type="button" class="link" @click="groupQuery=''">Сбросить поиск</button>
                    </p>
                  </div>
                </template>
                <div v-else class="empty">
                  <Icon name="lucide:check" size="26"/>Совпадений по названию нет
                  <button type="button" class="link" @click="groupMode=false">Проверить вручную</button>
                </div>
              </div>
              <template v-if="!groupMode">
                <div class="bar">
                  <input v-model="jump" placeholder="Перейти по названию или ID" aria-label="Перейти к записи" class="text" type="search" @keydown.enter.prevent="locate"/>
                  <button v-if="jump" :disabled="!hits.length" type="button" class="link" @click="locate">{{cursor+1}}/{{hits.length}} ↓</button>
                </div>
                <div ref="list" class="scroll all">
                  <div v-for="e in entries" :key="e.id" class="entry" :data-entry="e.id"
                    :class="{selected:e.id===anchor,hit:hits[cursor]?.id===e.id}">
                    <button type="button" class="rowname" :aria-pressed="anchor===e.id" @click="start(e)">
                      <span class="muted">{{entryCode(e.id)}} <em v-if="!e.active">Неактивна</em></span>
                      <strong>{{e.name}}</strong><span v-if="e.detail">{{e.detail}}</span>
                    </button>
                    <button v-if="comparing&&anchor!==e.id" type="button" class="plus" :aria-label="'Добавить вручную '+entryCode(e.id)"
                      :disabled="manual.includes(e.id)||automatic.has(e.id)" :title="manual.includes(e.id)||automatic.has(e.id)?'Уже в кандидатах':'Добавить к кандидатам'"
                      @click="add(e.id)"><Icon :name="manual.includes(e.id)||automatic.has(e.id)?'lucide:check':'lucide:plus'" size="18"/></button>
                  </div>
                </div>
              </template>
            </template>
          </section>
          <section>
            <h3><b>2</b> Сравнение <small v-if="comparing">Карточек · {{candidates.length}}</small></h3>
            <div v-if="!comparing" class="empty"><Icon name="lucide:mouse-pointer-click" size="29"/>
              {{groupMode&&groups.length?(shownGroups.length?'Выберите группу слева':'Измените запрос или сбросьте поиск'):'Выберите исходную карточку в разделе «Все записи»'}}
            </div>
            <div v-else :key="activeGroup?.id||anchor||0" class="scroll comparison">
              <div v-if="activeGroup" class="common">
                <p v-if="groupMode&&groupHidden">Текущая группа скрыта поиском. <button type="button" class="link" @click="groupQuery=''">Показать все группы</button></p>
                <span>{{activeGroup.reason}}</span>
                <strong v-for="name in activeGroup.names" :key="name">{{name}}</strong>
                <p v-if="kind==='locations'">Места разных объектов можно объединить только при слиянии самих объектов.</p>
                <p v-if="activeGroup.entries.length>maxEntries">За один раз можно объединить до {{maxEntries}} записей.</p>
              </div>
              <p class="tip">Отметьте только проверенные дубли и укажите, какую карточку оставить.</p>
              <div v-for="e in candidates" :key="e.id" class="option" :class="{kept:e.id===target}">
                <label class="check">
                  <input type="checkbox" :checked="selected.includes(e.id)" :aria-label="'Дубль '+entryCode(e.id)" :disabled="e.id===anchor" @change="toggle(e.id)"/>
                  <span>{{entryCode(e.id)}} · {{e.id===anchor?'Исходная':automatic.get(e.id)||'Вручную'}}</span>
                  <button v-if="manual.includes(e.id)" type="button" class="link" aria-label="Исключить кандидата" @click.prevent="checked.includes(e.id)&&toggle(e.id);manual=manual.filter(i=>i!==e.id)">×</button>
                </label>
                <strong>{{e.name}}</strong><div v-if="e.detail">{{e.detail}}</div>
                <div v-if="e.aliases?.length" class="muted">{{e.aliases.join(' · ')}}</div>
                <div v-if="e.note" class="muted">{{e.note}}</div>
                <label v-if="e.active" class="radio"><input type="radio" name="retained" :checked="e.id===target" :disabled="!selected.includes(e.id)" :aria-label="'Сохранить '+entryCode(e.id)" @change="choose(e.id)"/> Оставить эту карточку</label>
                <em v-else>Неактивная запись</em>
              </div>
              <p v-if="groupMode" class="tip">Чтобы добавить карточку вручную, откройте «Все записи» и нажмите «+».</p>
              <p v-else class="tip">{{automatic.size?'Добавьте другие варианты кнопкой «+» слева.':'Совпадений по имени нет. Кнопка «+» слева добавит кандидата вручную.'}}</p>
            </div>
          </section>
          <section>
            <h3><b>3</b> Связанные данные <small v-if="plan">{{sections.length}} групп</small></h3>
            <div v-if="checking" class="empty">Проверяем связи в РВК и РРД…</div>
            <div v-else-if="!plan" class="empty"><Icon name="lucide:network" size="32"/>{{selection?'Здесь появятся связи выбранных записей':'Для проверки связей отметьте минимум две карточки в разделе «Сравнение»'}}
              <UButton v-if="error&&selection" size="sm" @click="inspect">Проверить повторно</UButton>
            </div>
            <template v-else>
              <div v-if="plan.blocks.length||dirty" class="err" role="alert">
                {{dirty?'Решения изменены. Проверьте связи ещё раз.':plan.blocks.join(' ')}}
              </div>
              <div class="tabs">
                <button v-if="plan.conflicts.length" type="button" :aria-pressed="tab==='conflicts'" @click="switchTab('conflicts')">Совпадения мест · {{plan.conflicts.length}}</button>
                <button v-for="s in sections" :key="s.name" type="button" :aria-pressed="tab===s.name" @click="switchTab(s.name)">{{s.name}} · {{s.rows.length}}</button>
              </div>
              <template v-if="tab==='conflicts'">
                <div class="scroll decisions">
                  <p class="tip">Выберите итоговое место для каждой группы или сохраните разные места под разными названиями. Пробы будут перенесены вместе с местами.</p>
                  <article v-for="(group,j) in plan.conflicts" :key="j">
                    <h4>{{group[0]?.name}}</h4>
                    <button type="button" class="link" @click="split(group)">Оставить раздельно</button>
                    <div v-for="l in group" :key="l.id" class="option">
                      <strong>№ {{l.id}} · {{l.name}} · проб {{l.count}}</strong>
                      <div>{{title(l.source)}} <em v-if="!l.active">Удалено</em></div>
                      <div class="muted">{{l.note}}</div>
                      <button type="button" class="link" @click="unite(group,l)">Объединить группу в место № {{l.id}}</button>
                      <label class="place">Итог
                        <select :value="draft[l.id]?.keep||0" :aria-label="'Итог места '+l.id" @change="update({id:l.id,keep:Number(($event.target as HTMLSelectElement).value),name:l.name})">
                          <option value="0" disabled>Укажите решение</option>
                          <option v-for="other in group" :key="other.id" :value="other.id">{{l.id===other.id?'Оставить отдельно':'Перенести пробы в № '+other.id}}</option>
                        </select>
                      </label>
                      <input v-if="draft[l.id]?.keep===l.id" :value="draft[l.id]?.name" class="text" :aria-label="'Название места '+l.id" maxlength="1000" @input="update({id:l.id,keep:l.id,name:($event.target as HTMLInputElement).value})"/>
                      <span v-else-if="draft[l.id]?.keep" class="muted">Перенос в № {{draft[l.id]?.keep}}</span>
                    </div>
                  </article>
                </div>
              </template>
              <template v-else-if="current">
                <div class="bar"><input v-model="detailSearch" type="search" class="text" placeholder="Найти на вкладке" aria-label="Найти на вкладке"/></div>
                <div :key="tab" class="scroll">
                  <div v-for="(row,i) in details" :key="i" class="relation">
                    <span class="tag" :title="title(row.source)">{{entryCode(row.source)}}</span>
                    <div><strong>{{row.label}}</strong><span class="muted">{{row.description}}</span></div>
                  </div>
                  <p v-if="!details.length" class="empty">Нет совпадений</p>
                  <p v-for="w in plan.warnings" :key="w" class="tip">{{w}}</p>
                </div>
              </template>
              <div v-if="plan.conflicts.length" class="bar">
                <UButton size="sm" variant="outline" @click="inspect">Проверить решения</UButton>
                <UButton size="sm" variant="ghost" color="neutral" @click="draft={};inspect()">Сбросить решения</UButton>
              </div>
            </template>
          </section>
        </div>
      </div>
    </template>
    <template #footer>
      <div class="du-foot">
        <span v-if="!confirmOpen">{{picked.length?'Выбрано '+picked.length+' · '+(final?'Останется '+title(final.id):'Укажите итоговую карточку'):'Слияние требует отдельного подтверждения'}}</span>
        <UButton color="neutral" variant="outline" :disabled="working" @click="close">{{confirmOpen?'Вернуться к проверке':'Закрыть'}}</UButton>
        <UButton v-if="confirmOpen" color="error" :loading="working" :disabled="!ready||!accepted||!final||confirmation.trim()!==phrase(final.id)" @click="merge">Подтвердить слияние</UButton>
        <UButton v-else icon="lucide:combine" :disabled="!ready" @click="review">Перейти к подтверждению</UButton>
      </div>
    </template>
  </UModal>
</template>
<style scoped>
.du{--line:var(--space-erg-line,var(--ui-border));--paper:var(--space-erg-panel,var(--ui-bg));--ink:var(--space-erg-text,var(--ui-text-highlighted));--muted:var(--space-erg-muted,var(--ui-text-muted));--soft:var(--space-erg-raised,var(--ui-bg-elevated));--blue:var(--ui-primary);--tint:color-mix(in srgb,var(--blue) 8%,var(--paper));display:flex;flex:1;flex-direction:column;gap:10px;width:100%;height:100%;min-height:0;min-width:0;padding:12px 16px;background:var(--soft);color:var(--ink);font-size:13px;line-height:1.4}
.du *{box-sizing:border-box;min-width:0}
.toolbar,.du-foot,.bar,.check,.radio,.entry,.place,.toolbar label{display:flex;align-items:center;gap:8px}
.toolbar,.du-foot{flex-wrap:wrap}
.toolbar label,.du strong,.du h4{font-weight:600}
.toolbar .muted{margin-left:auto}
.du button:not(:disabled){cursor:pointer}
.du input,.du select{accent-color:var(--blue)}
.du input:is([type=checkbox],[type=radio]){width:15px;height:15px;flex:none}
.du :is(.text,select){background:var(--paper);color:inherit;border:1px solid var(--line);border-radius:6px;padding:7px 10px;font-size:13px;max-width:100%}
.du .text{width:100%}
.du :focus-visible{outline:2px solid var(--blue);outline-offset:-2px}
.columns{flex:1;display:grid;grid-template-columns:minmax(225px,28fr) minmax(245px,29fr) minmax(320px,43fr);gap:12px;min-height:0}
.du section{display:flex;flex-direction:column;min-height:0;border:1px solid var(--line);background:var(--paper);border-radius:10px;overflow:hidden}
.du h3{flex:none;font-size:15px;display:flex;align-items:center;gap:8px;font-weight:650;padding:12px;border-bottom:1px solid var(--line)}
.du h3 b,.tag,.plus{flex:none;background:var(--tint);color:var(--blue);border-radius:6px;padding:3px 8px;font-size:13px}
.du small{margin-left:auto;font-size:12px;font-weight:500;color:var(--muted)}
.du .muted,.du .tip,.rowname>span{color:var(--muted);font-size:12px}
.du .tip,.du .err,.bar{padding:9px 12px;flex:none}
.du .tip{background:var(--soft)}
.bar{border-bottom:1px solid var(--line)}
.scroll{flex:1;overflow:auto;min-height:0;overscroll-behavior:contain;scrollbar-gutter:stable}
.switcher{display:flex;margin:10px 12px;background:var(--soft);border:1px solid var(--line);border-radius:8px;padding:3px;gap:3px}
.switcher button{flex:1;display:flex;align-items:center;justify-content:center;gap:6px;padding:6px 3px;color:var(--muted);font-size:12px;font-weight:600;border-radius:5px;flex-wrap:wrap}
.switcher b,.counter{font-size:12px;font-weight:600;flex:none;font-variant-numeric:tabular-nums}
.switcher b{padding:1px 6px;border-radius:10px;background:var(--paper)}
.switcher button[aria-pressed=true]{background:var(--paper);box-shadow:0 1px 3px #0001;color:var(--blue)}
.switcher button[aria-pressed=true] b,.common{background:var(--tint)}
.group-pane{display:flex;flex:1;flex-direction:column;min-height:0}
.group-pane .bar{padding-top:0}
.group-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 10px;text-align:left;align-items:start;padding:12px 14px;width:100%;border-bottom:1px solid var(--line);overflow-wrap:anywhere;content-visibility:auto;contain-intrinsic-size:auto 88px}
.group-row:hover{background:var(--soft)}
.group-row[aria-pressed=true]{background:var(--tint);box-shadow:inset 3px 0 var(--blue)}
.group-row[aria-pressed=true] b{background:var(--paper)}
.group-row span{grid-column:1/-1}
.ids{font-size:12px;font-variant-numeric:tabular-nums}
.common{display:grid;gap:3px;padding:10px 12px;overflow-wrap:anywhere}
.common span{font-size:12px;color:var(--blue);font-weight:600}
.common p{font-size:12px}
.option{content-visibility:auto;contain-intrinsic-size:auto 110px}
.entry,.relation{border-bottom:1px solid var(--line);padding:9px 12px;overflow-wrap:anywhere;content-visibility:auto;contain-intrinsic-size:auto 65px}
.entry:hover,.relation:hover,.option:hover{background:var(--soft)}
.entry.selected{background:var(--tint);box-shadow:inset 3px 0 var(--blue)}
.entry.hit{outline:2px solid var(--blue);outline-offset:-2px}
.rowname{flex:1;text-align:left;display:grid;gap:3px;overflow-wrap:anywhere}
.plus{padding:6px;display:grid;place-content:center}
.plus:disabled{opacity:.55}
.option,.kept,.solution{margin:9px;border:1px solid var(--line);border-radius:8px;display:grid;gap:6px;padding:10px;overflow-wrap:anywhere}
.check{font-size:12px;color:var(--muted)}
.check .link{margin-left:auto;font-size:20px;line-height:1}
.du .kept{background:color-mix(in srgb,var(--paper) 92%,#10b981);border-color:color-mix(in srgb,var(--line) 52%,#10b981)}
.radio{border-top:1px solid var(--line);padding-top:7px;font-size:12px}
.du .link{color:var(--blue);font-weight:550;white-space:nowrap;text-align:left}
.du .link:hover{text-decoration:underline}
.tabs{display:flex;flex-wrap:wrap;gap:5px;padding:9px;max-height:29%;overflow:auto;border-bottom:1px solid var(--line);flex:none}
.tabs button{border:1px solid var(--line);border-radius:5px;padding:4px 7px;font-size:12px}
.tabs button[aria-pressed=true]{color:var(--ui-bg);background:var(--blue);border-color:var(--blue)}
.relation{display:flex;align-items:flex-start;gap:10px}
.relation span{display:block}
.du em,.du .err,.du .warn{font-style:normal;color:var(--ui-error)}
.du .err{background:color-mix(in srgb,var(--ui-error) 7%,var(--paper));max-height:22%;overflow:auto;overflow-wrap:anywhere}
.empty{display:flex;align-items:center;justify-content:center;flex-direction:column;gap:10px;padding:24px;text-align:center;flex:1;color:var(--muted)}
.du-foot{width:100%;justify-content:flex-end;font-size:13px}
.du-foot span{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.decisions article{margin:8px;padding:10px;background:var(--soft);border-radius:8px}
.decisions .option{background:var(--paper);margin-inline:0}
.place select{flex:1}
.du.confirmation{display:block;overflow:auto}
.confirmation section{display:grid;margin:8px auto;max-width:730px;padding:24px;gap:14px;overflow:visible;overflow-wrap:anywhere}
.confirmation .kept,.solution{margin:0}
.confirmation h2{font-size:20px;font-weight:650}
.confirmation ul{list-style:disc;padding-left:20px}
.confirmation .check{font-size:14px;color:inherit}
.confirmation .text{margin-top:6px}
@media(max-width:930px){
 .du{overflow:auto;padding:8px}
 .columns{display:flex;flex-direction:column;flex:none;gap:8px}
 .columns section{height:46dvh;min-height:320px}
 .columns section:last-child{height:68dvh}
 .toolbar .muted{margin-left:0}
 .du-foot span{flex-basis:100%}
}
</style>
