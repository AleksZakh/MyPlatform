const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
const read = (file) => fs.readFileSync('app/components/lab/' + file + '.vue', 'utf8')
const rrd = (file) => read('reviewed-documents/' + file)
const workspace = rrd('ReviewWorkspace')
const hint = rrd('RegistryText')
const detail = rrd('ReviewDetails')

test('five registry actions use the local full-colour icons and keep their handlers', () => {
  const toolbar = workspace.split('<header class="rrd-header">')[1].split('</header>')[0]
  const buttons = toolbar.match(/<UButton\b[\s\S]*?<\/UButton>/g)
  for (const [label, icon, click] of [
    ['Обновить', 'data-transfer-sync', 'refresh'],
    ['Карточки объектов', 'office-business-card', 'showObjects=true'],
    ['Настройки доступа', 'security-shield-settings', 'showAccess=true'],
    ['Статистика', 'trading-graph', 'showStatistics=true'],
    ['Настройка полей', 'app-window-layout', 'settings']
  ]) {
    const button = buttons.find(b => b.includes(label))
    assert.ok(button?.includes('streamline-freehand-color:' + icon), label)
    assert.ok(button.includes('@click="' + click + '"'))
  }
  assert.doesNotMatch(toolbar, /Столбцы/)
  const incoming = read('incominginspection')
  assert.match(incoming, /<UTooltip text="Настройка полей">[\s\S]*?@click="tableSettingsOpen"[\s\S]*?streamline-freehand-color:app-window-layout[\s\S]*?Настройка полей\s*<\/UButton>/)
  assert.doesNotMatch(incoming, /настройка полей таблицы/i)
})

test('all values use either the composition/layer hint or the one-line text component', () => {
  assert.match(workspace, /RegistryHint v-if="c.key==='materials'\|\|c.key==='layer'"/)
  assert.match(workspace, /RegistryText v-else :text="value\(r,c.key\)"/)
  assert.match(workspace, /@activate="openDetail\(r.id,c.key==='attachments'\?'files':'main'\)"/)
  assert.match(hint, /white-space:nowrap;text-overflow:ellipsis;overflow:hidden/)
  assert.match(hint, /el.scrollWidth > el.clientWidth/)
  assert.match(hint, /observer\?\.unobserve\(box\)/)
  assert.match(hint, /<div class="rrd-text-full">{{ text }}<\/div>/)
  assert.doesNotMatch(hint, /v-html|\$fetch/)
})

test('empty, short, explicit line breaks and real pixel overflow have distinct displays', () => {
  // Exercise the Vue computed properties and the measurement with a minimal DOM test double.
  const source = hint.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1]
  const code = ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  const run = new Function('require','exports','defineProps','defineEmits',code + '\nreturn {line,preview,measure,clipped,text}')
  for (const [input,width,output,clipped] of [
    ['',0,'—',false], ['Текст',90,'Текст',false], ['Объект',101,'Объект',true],
    ['М-4\r\nМ-11',60,'М-4…',true], ['Пункт 1\nПункт 2',100,'Пункт 1…',true]
  ]) {
    const vm = run(()=>({computed:f=>({get value(){return f()}}),ref:value=>({value}),onMounted(){},onBeforeUnmount(){},watch(){}}),{},()=>({text:input}),()=>()=>{})
    vm.line.value={isConnected:true,scrollWidth:width,clientWidth:100}
    vm.measure()
    assert.equal(vm.preview.value,output)
    assert.equal(vm.clipped.value,clipped)
    assert.equal(vm.text.value,input||'—')
    vm.line.value.clientWidth=300
    vm.measure()
    if (!input.includes('\n'))assert.equal(vm.clipped.value,false)
  }
})

test('details fill modal body, object and note span the grid, administrative fields stay conditional', () => {
  assert.match(detail,/body:'flex flex-col w-full min-w-0 min-h-0 flex-1/)
  assert.match(detail,/\.rrd-detail-body\s*\{[^}]*width:100%[^}]*overflow:auto/)
  assert.match(detail,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/)
  assert.match(detail,/@media\(max-width:700px\).*grid-template-columns:1fr/)
  for (const title of ['Объект','Примечание']) assert.ok(detail.includes('rrd-detail-field rrd-wide"><span>'+title+'</span>'))
  assert.match(detail,/r\.createdBy&&r\.createdAt\?/)
})
