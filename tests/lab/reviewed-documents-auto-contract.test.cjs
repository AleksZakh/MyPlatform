const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const ts = require('typescript')
const vue = require('vue')
const sfc = readFileSync('app/components/lab/reviewed-documents/CreateReview.vue', 'utf8')
const script = sfc.match(/<script setup[^>]*>([\s\S]*?)<\/script>/)[1]
const compile = source => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText
const shared = {'./reviewFeedback':{useReviewFeedback:()=>({notify:()=>{},errors:()=>{}})}}
function sourceModule(name, path) {
  const out = {}
  new Function('exports', 'require', compile(readFileSync(path, 'utf8')))(out, dep => shared[dep])
  shared[name] = out
}
shared.vue = vue
for (const name of ['concrete', 'date', 'create']) {
  sourceModule('./' + name, 'shared/lab-reviewed-documents/' + name + '.ts')
  shared['~~/shared/lab-reviewed-documents/' + name] = shared['./' + name]
}
sourceModule('~/composables/useReviewContract', 'app/composables/useReviewContract.ts')
const a = {id: 10, name: 'М-4'}, b = {id: 20, name: 'М-1'}
const first = {id: 101, name: 'Д-1'}, second = {id: 102, name: 'Д-2'}
const page = (...rows) => ({ rows, hasNext: false })
function setup(t, load, isNew = true) {
  const scope = vue.effectScope()
  t.after(() => scope.stop())
  const vm = scope.run(() => shared['~/composables/useReviewContract'].useReviewContract(isNew, load))
  return Object.assign(vm, {stop: () => scope.stop()})
}

test('unique match, change to an unrelated object and clear', async t => {
  const vm = setup(t, async id => id === a.id ? page(first) : page())
  await vm.selectObject(a)
  assert.equal(vm.basis.value, 'contract')
  assert.equal(vm.contract.value.id, first.id)
  assert.equal(vm.contractFilterId.value, undefined)
  await vm.selectObject(b)
  assert.equal(vm.contract.value, null)
  assert.equal(vm.basis.value, 'none')
  assert.equal(vm.contractState.value, 'empty')
  await vm.selectObject(a)
  vm.selectObject(null)
  assert.equal(vm.contract.value, null)
  assert.equal(vm.contractState.value, 'idle')
})

test('never infer a unique contract from several rows or a partial page', async t => {
  for (const data of [page(first,second), {rows:[first],hasNext:true}]) {
    const vm = setup(t, async () => data)
    await vm.selectObject(a)
    assert.equal(vm.contractState.value, 'multiple')
    assert.equal(vm.basis.value, 'contract')
    assert.equal(vm.contract.value, null)
    vm.chooseContract(second)
    await vm.selectObject(a)
    assert.equal(vm.contract.value.id, second.id)
    assert.equal(vm.contractState.value, 'idle')
  }
})

test('manual contract first restricts object choices, a guarantee letter is preserved', async t => {
  let calls = 0
  const vm = setup(t, async () => { calls++; return page(first) })
  vm.chooseBasis('contract')
  vm.chooseContract(second)
  assert.equal(vm.contractFilterId.value, second.id)
  await vm.selectObject(a)
  assert.equal(vm.contract.value.id, second.id)
  vm.chooseBasis('letter')
  vm.letter.value = 'ГП 07'
  await vm.selectObject(b)
  assert.equal(vm.letter.value, 'ГП 07')
  assert.equal(vm.contract.value, null)
  assert.equal(calls, 0)
})

test('out-of-order results, including A → B → A, cannot select a stale contract', async t => {
  const queue = []
  const vm = setup(t, (id,signal) => new Promise((resolve,reject) => queue.push({resolve,reject,signal})))
  const old = vm.selectObject(a), mid = vm.selectObject(b), last = vm.selectObject(a)
  assert.equal(queue[0].signal.aborted, true)
  queue[1].reject(new Error('late failure'))
  await mid
  assert.equal(vm.checkingContract.value, true)
  queue[2].resolve(page(second))
  await last
  queue[0].resolve(page(first))
  await old
  assert.equal(vm.contract.value.id, second.id)
  assert.equal(vm.checkingContract.value, false)
})

test('manual change, clearing and unmount cancel pending requests', async t => {
  for (const action of [v=>v.chooseBasis('none'), v=>v.chooseBasis('letter'), v=>v.selectObject(null), v=>v.stop()]) {
    let resolve, signal
    const vm = setup(t, (id,s) => new Promise(r=>{resolve=r;signal=s}))
    const result = vm.selectObject(a)
    action(vm)
    assert.equal(signal.aborted, true)
    resolve(page(first))
    await result
    assert.equal(vm.contract.value, null)
    assert.equal(vm.checkingContract.value, false)
  }
})

test('lookup error requires explicit choice and can be retried', async t => {
  let failed = false
  const vm = setup(t, async () => { if (!failed) {failed=true; throw new Error('offline')} return page(first) })
  await vm.selectObject(a)
  assert.equal(vm.contractState.value,'error')
  assert.equal(vm.basis.value,'contract')
  assert.equal(vm.contract.value,null)
  await vm.findContract()
  assert.equal(vm.contract.value.id,first.id)
})

test('existing snapshots keep the saved basis and object filter', async t => {
  let calls = 0
  const vm = setup(t, async () => {calls++; return page(first)}, false)
  vm.basis.value = 'contract'
  vm.contract.value = second
  await vm.selectObject(a)
  await vm.findContract()
  assert.equal(calls,0)
  assert.equal(vm.contractFilterId.value,second.id)
})

test('create from object card blocks save only while pending and sends the linked ID twice', async t => {
  const scope = vue.effectScope()
  t.after(() => scope.stop())
  const calls = []
  let resolve
  async function fetch(url, options) {
    if (url.endsWith('/form')) return { year: 2026 }
    if (url.endsWith('/options')) {
      assert.deepEqual(options.query,{kind:'contracts',objectId:a.id,page:1})
      return new Promise(r => {resolve=r})
    }
    calls.push([url.split('/').pop(),options.body.objectId,options.body.contractId])
    return page()
  }
  const context = {exports:{}, ref:vue.ref, computed:vue.computed, watch:vue.watch, nextTick:vue.nextTick,
    require:key=>shared[key], defineProps:()=>({initialObject:a}), defineEmits:()=>()=>{},
    useRecordWindow:()=>({expanded:vue.ref(false)}), onMounted:()=>{}, onBeforeUnmount:()=>{}, $fetch:fetch}
  const form = new Function(...Object.keys(context), compile(script) +
    '\nreturn {init,save,checkingContract,incomingDate,incomingNumber,type,contractor,status}')
  const vm = scope.run(() => form(...Object.values(context)))
  await vm.init()
  vm.incomingDate.value = '22.12.2024'
  vm.incomingNumber.value = '100'
  vm.type.value = {id:4, code:'АБС'}
  vm.contractor.value = {id:9}
  vm.status.value = 'NOT_RECOMMENDED'
  assert.equal(vm.checkingContract.value,true)
  await vm.save()
  assert.deepEqual(calls, [])
  resolve(page(first))
  await new Promise(r => setImmediate(r))
  await vm.save()
  assert.deepEqual(calls, [['duplicates',10,101], ['records',10,101]])
})
