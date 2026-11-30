import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const ts = require('typescript');
function compile(source, filename) {
  const compiled = ts.transpileModule(source, {
    fileName: filename, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }, reportDiagnostics: true,
  });
  assert.equal(compiled.diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0);
  return compiled.outputText;
}
const helperSource = readFileSync('shared/utils/home-background.ts', 'utf8');
const helperModule = { exports: {} };
vm.runInNewContext(compile(helperSource, 'home-background.ts'), { exports: helperModule.exports, module: helperModule });
const helpers = helperModule.exports;
const component = readFileSync('app/components/home/HomeBackgroundSlideshow.vue', 'utf8');
const script = component.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1];
const compiled = compile(script + '\nglobalThis.inspect = { currentIndex, canAnimate, zoomEnabled };', 'HomeBackgroundSlideshow.ts');

// Exercise the real component script with deterministic mocks of Vue and browser lifecycle.
// No network, real time delays, or production DB needed. This is not a browser rendering test.
function mount({ settings = {}, reduced = true, contrast = 'normal' } = {}) {
  const timers = new Map(), docListeners = new Map(), mediaListeners = new Map(), mountFns = [], destroyFns = [], watches = [];
  let sequence = 0;
  const preferences = { value: { display: { homeBackground: { ...helpers.defaultHomeBackground(), ...settings }, contrast } } };
  const document = { hidden: false, addEventListener: (n, f) => docListeners.set(n, f), removeEventListener: n => docListeners.delete(n) };
  const mediaQuery = { matches: reduced, addEventListener: (n, f) => mediaListeners.set(n, f), removeEventListener: n => mediaListeners.delete(n) };
  const context = {
    require: name => { assert.equal(name, '~~/shared/utils/home-background'); return helpers; }, exports: {},
    ref: value => ({ value }), computed: get => ({ get value() { return get(); } }),
    useUserPreferences: () => ({ preferences }),
    onMounted: fn => mountFns.push(fn), onBeforeUnmount: fn => destroyFns.push(fn),
    watch: (sources, cb, opts) => { const entry = { sources, cb, values: sources.map(s => typeof s === 'function' ? s() : s.value) }; watches.push(entry); if (opts.immediate) cb(); return () => watches.splice(watches.indexOf(entry), 1); },
    document, window: { matchMedia: () => mediaQuery, setInterval: (fn, ms) => { timers.set(++sequence, { fn, ms }); return sequence; }, clearInterval: id => timers.delete(id) },
  };
  vm.runInNewContext(compiled, context);
  mountFns.forEach(fn => fn());
  function notify() { for (const w of [...watches]) { const values = w.sources.map(s => typeof s === 'function' ? s() : s.value); if (values.some((v,i) => !Object.is(v,w.values[i]))) { w.values = values; w.cb(); } } }
  return {
    state: context.inspect, timers, mediaListeners, docListeners,
    tick: () => [...timers.values()].forEach(t => t.fn()),
    save: (patch, nextContrast) => { preferences.value.display.homeBackground = { ...preferences.value.display.homeBackground, ...patch }; if (nextContrast) preferences.value.display.contrast = nextContrast; notify(); },
    motion: value => mediaListeners.get('change')?.({matches:value}),
    hidden: value => { document.hidden = value; docListeners.get('visibilitychange')?.(); },
    unmount: () => destroyFns.forEach(fn => fn()),
  };
}

test('regression: reduced motion true still changes slides every 30 seconds, no animation', () => {
  const s = mount();
  assert.equal(s.state.currentIndex.value, 0);
  assert.equal(s.state.canAnimate.value, false);
  assert.equal(s.timers.size, 1);
  assert.equal([...s.timers.values()][0].ms, 30000);
  s.tick(); assert.equal(s.state.currentIndex.value, 1);
  for (let i = 0; i < 4; i++) s.tick();
  assert.equal(s.state.currentIndex.value, 0);
  s.unmount(); assert.equal(s.timers.size, 0);
});
test('saving a fixed background stops timer; interval, order and animation apply independently', () => {
  const s = mount();
  s.save({enabled:false, fixedSlide:'laboratory'});
  assert.equal(s.timers.size, 0); assert.equal(s.state.currentIndex.value, 4);
  s.save({enabled:true, intervalSeconds:10, order:'random', animation:'on', zoom:true});
  assert.equal(s.timers.size, 1); assert.equal([...s.timers.values()][0].ms, 10000);
  assert.equal(s.state.canAnimate.value,true); assert.equal(s.state.zoomEnabled.value,true);
  s.tick(); assert.notEqual(s.state.currentIndex.value,4);
  s.save({animation:'off'}); assert.equal(s.state.canAnimate.value,false); assert.equal(s.state.zoomEnabled.value,false); assert.equal(s.timers.size,1);
  s.unmount();
});
test('changing system motion preference does not restart rotation, hiding tab pauses it', () => {
  const s = mount({reduced:false});
  s.tick(); const index = s.state.currentIndex.value;
  const timer = [...s.timers.keys()][0];
  s.motion(true); assert.equal(s.state.canAnimate.value,false); assert.equal([...s.timers.keys()][0],timer);
  s.hidden(true); assert.equal(s.timers.size,0); assert.equal(s.state.currentIndex.value,index);
  s.hidden(false); assert.equal(s.timers.size,1); s.tick(); assert.equal(s.state.currentIndex.value,index+1);
  s.unmount(); assert.equal(s.timers.size,0); assert.equal(s.docListeners.size,0); assert.equal(s.mediaListeners.size,0);
});
test('high contrast stops rotation, returning to normal restores it', () => {
  const s = mount({contrast:'high'}); assert.equal(s.timers.size,0);
  s.save({},'normal'); assert.equal(s.timers.size,1);
  s.save({},'high'); assert.equal(s.timers.size,0); s.unmount();
});
