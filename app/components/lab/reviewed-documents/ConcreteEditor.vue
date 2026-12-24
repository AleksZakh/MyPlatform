<script setup lang="ts">
import {useReviewFeedback} from './reviewFeedback'
const {notify}=useReviewFeedback()
import ReviewSelect from './ReviewSelect.vue'
import { computed, onMounted, ref, watch } from 'vue'
import {
  axisOf, changeKind, formatConcrete, methodName, typedKind, warningsFor,
  type Axis, type Catalog, type ConcreteKind, type Method, type Result, type Values
} from '~~/shared/lab-reviewed-documents/concrete'
import { displayRegistryMixture } from '~~/shared/lab-reviewed-documents/registry'

const props=defineProps<{modelValue:string;kind:ConcreteKind;parsed:Result;unchanged:boolean;issue:string}>()
const emit=defineEmits<{'update:modelValue':[value:string];'update:kind':[value:ConcreteKind]}>()
const values=computed(()=>props.parsed.values)
const axis=computed(()=>axisOf(values.value.m))
const catalog=ref<Catalog>()
const loading=ref(false),unavailable=ref(false),help=ref(false),copyStatus=ref('')
const notices=computed(()=>warningsFor(values.value,catalog.value))
const legacy=computed(()=>props.unchanged&&!!props.modelValue.trim()&&props.parsed.phase!=='empty'&&props.parsed.canonical!==props.modelValue.trim())
const preview=computed(()=>legacy.value?displayRegistryMixture('БСТ',props.modelValue):props.parsed.display)
const blocked=computed(()=>!props.unchanged&&!!props.parsed.error)
const invalid=computed(()=>props.parsed.phase==='invalid')
const choices=[['БСТ','Тяжёлая'],['БСМ','Мелкозернистая']] as const
function options(a:Axis,value:string){
  const active=catalog.value?.[a]||[]
  return value&&!active.includes(value)?[value,...active]:active
}
async function load(){
  if(loading.value)return
  loading.value=true
  unavailable.value=false
  try{catalog.value=await $fetch<Catalog>('/api/lab/reviewed-documents/concrete-values',{retry:0})}
  catch{unavailable.value=true}
  finally{loading.value=false}
}
onMounted(load)
watch(()=>props.modelValue,()=>{copyStatus.value=''})
function read(e:Event){return (e.target as HTMLInputElement|HTMLSelectElement).value}
function input(raw:string){
  const kind=typedKind(raw)
  if(kind)emit('update:kind',kind)
  emit('update:modelValue',raw)
}
function chooseKind(kind:ConcreteKind){
  if(values.value.kind===kind)return
  notify('Тип смеси',kind,'info')
  emit('update:kind',kind)
  if(props.parsed.phase==='empty')return
  const raw=props.modelValue
  emit('update:modelValue',typedKind(raw)?changeKind(raw,kind):kind+' '+raw.trimStart())
}
const examples=['30 4 1300 8','30 4 2200 10','20 3','БСМ В25 П4 F₁ 200 W6','В25 П4 F300 W12']
function example(raw:string){
  if(props.modelValue.trim()&&props.modelValue!==raw&&!window.confirm('Заменить введённые характеристики выбранным примером?'))return
  input(raw)
}
function set(parts:Partial<Values>){
  if(invalid.value)return
  // The text is the only draft. Reformat on a deliberate select, never on a keystroke.
  input(formatConcrete({...values.value,...parts}))
}
function method(m:Method){set(m?{m}:{m:'',f:''})}
async function copy(){
  const text=preview.value
  if(!text)return
  try{await navigator.clipboard.writeText(text);copyStatus.value='Скопировано'}
  catch{copyStatus.value='Выделите наименование и нажмите Ctrl+C'}
}

watch(copyStatus,msg=>{if(msg)notify(msg,'','info')})
watch(unavailable,v=>{if(v)notify('Списки значений недоступны','Можно ввести характеристики вручную.','warning')})
</script>

<template>
  <section class="mix" aria-label="Смесь / карта">
    <div class="line">
      <strong>Смесь / карта</strong>
      <button type="button" class="link help" :aria-expanded="help" @click="help=!help"><Icon name="lucide:circle-help" size="15"/>{{ help?'Скрыть подсказку':'Как вводить' }}</button>
    </div>
    <p v-if="help" class="hint">Введите два числа (30 4) либо четыре (30 4 1300 8). В третьем блоке первая цифра обозначает метод, остальные — марку. Можно вписать «БСМ В25 П4 F2 200 W8» или выбрать значения ниже. Для короткой записи достаточно В и П.</p>
    <div class="top">
      <div>
        <span>Тип бетонной смеси</span>
        <div class="switch" role="group" aria-label="Тип бетонной смеси">
          <button v-for="[code,label] in choices" :key="code" type="button" :aria-pressed="values.kind===code" @click="chooseKind(code)">
            <b>{{ code }}</b> <span>{{ label }}</span>
          </button>
        </div>
      </div>
      <label>Характеристики смеси
        <span class="entry">
          <input :value="modelValue" maxlength="2000" :aria-invalid="blocked||!!issue" aria-label="Характеристики смеси"
            placeholder="30 4 1300 8" autocomplete="off" :spellcheck="false" @input="input(read($event))"/>
          <button v-if="modelValue" type="button" aria-label="Очистить характеристики" @click="input('')">×</button>
        </span>
      </label>
      <div class="fields">
        <div class="rrd-param">Класс прочности
          <ReviewSelect label="Класс прочности" :model-value="values.b" :disabled="invalid||!catalog" :class="{warn:notices['B']}"
              :items="[{value:'',label:'В —'},...options('B',values.b).map(x=>({value:x,label:'В'+x}))]"
              @update:model-value="set({b:$event})"/>
        </div>
        <div class="rrd-param">Подвижность
          <ReviewSelect label="Подвижность" :model-value="values.p" :disabled="invalid||!catalog" :class="{warn:notices['P']}"
              :items="[{value:'',label:'П —'},...options('P',values.p).map(x=>({value:x,label:'П'+x}))]"
              @update:model-value="set({p:$event})"/>
        </div>
        <div>
          <span>Морозостойкость</span>
          <div class="pair">
            <ReviewSelect label="Метод испытания" :model-value="values.m" :disabled="invalid" :class="{warn:parsed.phase==='method'}"
              :items="[{value:'',label:'Метод'},{value:'1',label:'F₁',search:'1 F1'},{value:'2',label:'F₂',search:'2 F2'}]"
              @update:model-value="method($event as Method)"/>
            <ReviewSelect label="Марка морозостойкости" :model-value="values.f" :disabled="invalid||!catalog||!values.m" :class="{warn:notices[axis]}"
              :items="[{value:'',label:'Марка'},...options(axis,values.f).map(x=>({value:x,label:''+x}))]"
              @update:model-value="set({f:$event})"/>
          </div>
        </div>
        <div class="rrd-param">Водонепроницаемость
          <ReviewSelect label="Водонепроницаемость" :model-value="values.w" :disabled="invalid||!catalog" :class="{warn:notices['W']}"
              :items="[{value:'',label:'W —'},...options('W',values.w).map(x=>({value:x,label:'W'+x}))]"
              @update:model-value="set({w:$event})"/>
        </div>
      </div>
    </div>
    <div v-if="help||(!modelValue&&!unchanged)" class="examples">
      <span>Примеры ввода</span>
      <button v-for="sample in examples" :key="sample" type="button" :aria-label="'Вставить пример '+sample" @click="example(sample)">{{sample}}</button>
    </div>
    <p v-if="legacy" class="hint">Сохранится исходное обозначение. Чтобы заменить его, измените строку или выберите характеристики.</p>
    <div v-if="parsed.phase==='method'" class="attention line" role="alert">
      <span>{{ legacy?'Для изменения укажите метод испытания.':parsed.error }}</span>
      <div class="choices">
        <button v-if="parsed.alternate" type="button" @click="set({m:'1',f:parsed.alternate})">F₁ {{ parsed.alternate }}</button>
        <button type="button" @click="method('1')">F₁ {{ values.f }}</button>
        <button type="button" @click="method('2')">F₂ {{ values.f }}</button>
      </div>
    </div>
    <p v-else-if="blocked||issue" class="attention" role="alert">{{ issue||parsed.error }}</p>
    <div class="box">
      <div class="result line">
        <div>
          <span>{{ legacy?'В реестре сейчас':'Наименование в реестре' }}</span>
          <div class="name" aria-live="polite">
            <strong v-if="preview">{{ preview }}</strong>
            <span v-else>{{ parsed.phase==='empty'?'Введите строку или выберите характеристики из списка':'Ожидается уточнение' }}</span>
            <button v-if="preview" type="button" class="copy" aria-label="Копировать наименование" title="Копировать наименование" @click="copy"><Icon name="lucide:copy" size="16"/></button>
            <small role="status">{{ copyStatus }}</small>
          </div>
        </div>
        <span v-if="legacy" class="badge">Без изменений</span>
        <span v-else-if="parsed.phase==='ready'" class="badge" :class="{warn:Object.keys(notices).length}">{{ Object.keys(notices).length?'Проверьте значения':values.m?'Полная запись':'Короткая запись' }}</span>
      </div>
    </div>
    <div v-if="loading" role="status">Загрузка списка № 11…</div>
    <div v-else-if="unavailable" class="attention" role="alert">Список № 11 недоступен. Работает ручной ввод и проверка диапазонов. <button type="button" class="link" @click="load">Повторить</button></div>
    <div v-if="!invalid&&Object.keys(notices).length" class="attention" role="status">{{ Object.values(notices).join('. ') }}. Проверьте значения. Сохранение разрешено при полном или коротком обозначении.</div>
    <div class="line">
      <span v-if="invalid" class="hint">Чтобы выбрать значения из списков, исправьте или очистите строку.</span>
      <span v-else class="hint">{{ values.m&&values.f?'Морозостойкость '+methodName(values.m)+' — метод испытания '+values.m+', марка '+values.f+'.':'Для короткой записи оставьте только В и П.' }}</span>
      <button v-if="!invalid&&(values.m||values.f||values.w)" class="link" type="button" @click="set({m:'',f:'',w:''})">Убрать F и W</button>
    </div>
  </section>
</template>
<style scoped>
.mix{--blue:var(--ui-primary,#2563eb);--border:var(--ui-border,#cbd5e1);--ink:var(--ui-text-highlighted,#172b48);--bg:var(--ui-bg,#fff);--muted:var(--ui-text-muted,#536989);--amber:#a45605;container-type:inline-size;display:grid;grid-template-columns:minmax(0,1fr);gap:8px;min-width:0;font-size:12px;color:var(--ink)}
.dark .mix{--amber:#fbbf24}
.line,.name,.choices,.pair,.switch,.entry{display:flex;align-items:center;gap:7px}
.line,.name,.choices{flex-wrap:wrap}.line{justify-content:space-between}.line>strong{font-size:14px}
.top,.fields{display:grid;gap:12px;grid-template-columns:minmax(326px,38%) minmax(0,1fr)}
.mix label,.top>div,.fields>div{display:flex;flex-direction:column;gap:4px;min-width:0}
.switch{border:1px solid var(--border);border-radius:7px;padding:2px;background:var(--ui-bg-elevated,#f4f7fb);gap:2px}
.mix button{cursor:pointer}.mix button:disabled,.mix .rrd-select:disabled{opacity:.62;cursor:default}
.switch button,.choices button{padding:5px 7px;border-radius:5px;border:1px solid transparent;line-height:17px;flex:auto;white-space:nowrap}
.switch button[aria-pressed=true],.choices button{border-color:currentColor;background:var(--bg);color:var(--blue)}
.mix .rrd-select,.mix input{color:inherit;border:1px solid var(--border);border-radius:6px;box-sizing:border-box;min-width:0;width:100%;padding:5px 7px;background:var(--bg);font-size:14px;height:33px}
.entry{position:relative}.entry input{height:35px;padding-right:30px;font-size:15px;letter-spacing:.03em}
.entry button{position:absolute;right:7px;font-size:20px;padding:0 4px;color:var(--muted)}
.mix :is(input,button,select):focus-visible{outline:2px solid var(--blue);outline-offset:1px}
.box{border-radius:8px;overflow:hidden;border:1px solid color-mix(in srgb,var(--blue) 34%,var(--border))}
.result{background:color-mix(in srgb,var(--blue) 6%,var(--bg));padding:8px 12px;border-bottom:1px solid var(--border)}
.result>div{min-width:0}.name{overflow-wrap:anywhere}.name strong{font-size:13px;font-weight:700;line-height:1.4;user-select:all}
.badge{font-size:11px;border-radius:20px;padding:3px 8px;color:var(--ui-success,#137755);background:color-mix(in srgb,currentColor 10%,var(--bg))}
.fields{grid-template-columns:1fr 1fr 1.45fr 1.18fr;padding:9px 12px 11px}
.pair .rrd-select:first-child{width:46%}.pair .rrd-select:last-child{flex:1}
.hint,.fields,.result>div>span{color:var(--muted)}.fields .rrd-select{color:var(--ink);font-weight:600}
.link{color:var(--blue);font-size:12px}.link:hover{text-decoration:underline}
.attention,.mix .warn{color:var(--amber);border-color:currentColor}
.attention{background:color-mix(in srgb,var(--amber) 8%,var(--bg));padding:6px 10px;border-radius:6px}
.mix input[aria-invalid=true]{border-color:var(--amber);box-shadow:0 0 0 1px var(--amber)}
@container(max-width:720px){.top{grid-template-columns:1fr}.fields{grid-template-columns:1fr 1fr}}
@container(max-width:425px){.fields{grid-template-columns:1fr}.switch{flex-wrap:wrap}.switch button{white-space:normal}.entry input{font-size:13px}}

.mix{gap:11px;font-size:13px;line-height:1.4}
.line>strong{font-size:17px;letter-spacing:-.01em}
.help,.copy,.examples{display:flex;align-items:center;gap:6px}
.copy,.examples button{font-size:12px;border:1px solid var(--border);border-radius:6px;color:var(--ink);padding:5px 9px;background:var(--ui-bg-elevated,#f5f8fd)}
.copy{color:var(--blue);padding:6px;background:var(--bg);margin-inline-start:4px}
.examples{flex-wrap:wrap;color:var(--muted);font-size:12px}
.examples span{margin-right:5px}.examples button:hover,.copy:hover{border-color:var(--blue);color:var(--blue)}
.top{gap:18px;font-weight:550}
.switch button{padding-block:8px}
.entry input{height:41px;font-weight:450;font-size:16px;letter-spacing:.035em;padding-left:12px}
.result{padding:11px 16px;background:color-mix(in srgb,var(--blue) 7%,var(--bg))}
.name strong{letter-spacing:.01em;color:color-mix(in srgb,var(--ink) 68%,var(--blue))}
.badge{font-size:12px;font-weight:600}
.top{grid-template-columns:minmax(0,1.2fr) minmax(0,.8fr) minmax(0,2fr);gap:12px;align-items:end}
.top .fields{display:grid;padding:0;gap:8px;grid-template-columns:minmax(0,1fr) minmax(0,.94fr) minmax(0,1.62fr) minmax(0,1.38fr);align-items:end;font-size:12px;line-height:1.25}
.top .fields :deep(.rrd-select),.top .entry input{height:36px;font-size:13px;padding-inline:6px;letter-spacing:normal}
.top .entry input{padding-right:29px}
.top .switch button{font-size:12px;padding:6px 4px}
.top .switch{height:36px}
.top .fields .pair{gap:5px}
.top .fields .pair :deep(.rrd-select:first-child){width:49%}
.top .fields :deep(.rrd-select){display:flex;align-items:center;gap:2px;padding-inline:6px;width:100%;min-width:0}
.top .fields :deep(.rrd-select [data-slot="trailing"]){position:static;margin-left:auto;padding:0;flex:none}
.top .fields :deep(.rrd-select [data-slot="value"]){min-width:0}
.top .fields .pair :deep(.rrd-select){padding-inline:3px}
.top .fields .pair :deep(.rrd-select:first-child){flex:none;width:49%}
.top .fields .pair :deep(.rrd-select:last-child){flex:1;width:0}

.top .fields label,.top .fields>div{overflow-wrap:anywhere}
.result{border-bottom:0}
@container(max-width:1080px){
 .top{grid-template-columns:1fr 1fr}
 .top>div:first-child{grid-column:1/-1;max-width:330px}
 .top .fields{gap:5px;font-size:11px}
}
@container(max-width:950px){
 .top{grid-template-columns:minmax(0,1fr)}
 .top .fields{gap:9px;font-size:12px}
}
@container(max-width:490px){.top .fields{grid-template-columns:1fr 1fr}.top .switch{height:auto}}
.hint{font-size:12px}
@container(max-width:720px){.top,.fields{gap:10px}.fields,.result{padding:10px}}
</style>
