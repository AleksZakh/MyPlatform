import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveGlassSettings } from '../../shared/utils/space-glass-settings';
import { defaultPreferences, normalizePreferences, preferencesPatchSchema, mergePreferencesPatch } from '../../shared/utils/user-preferences';

test('legacy profiles retain presets, null means automatic',()=>{
  const defaults=defaultPreferences();
  assert.equal(defaults.display.glassTransparency,null);assert.equal(defaults.display.glassBlur,null);
  const {glassTransparency,glassBlur,...legacy}=defaults.display;
  assert.equal(normalizePreferences({...defaults,display:{...legacy,palette:'comfort',glassStyle:'deep'}}).display.palette,'comfort');
  assert.deepEqual(resolveGlassSettings('deep',null,null),{transparency:24,blur:22});
  assert.deepEqual(resolveGlassSettings('frosted',null,null),{transparency:12,blur:12});
});
test('solid ignores overrides and numeric limits are bounded',()=>{
  assert.deepEqual(resolveGlassSettings('solid',25,24),{transparency:0,blur:0});
  assert.deepEqual(resolveGlassSettings('deep',50,-2),{transparency:25,blur:0});
  assert.deepEqual(resolveGlassSettings('deep',0,0),{transparency:0,blur:0});
  for(const val of [-1,26,1.5,'25']) assert.equal(preferencesPatchSchema.safeParse({display:{glassTransparency:val}}).success,false);
  for(const val of [-1,25,1.5,'24']) assert.equal(preferencesPatchSchema.safeParse({display:{glassBlur:val}}).success,false);
});
test('saved overrides survive legacy PATCH and can be reset explicitly',()=>{
  const cur=defaultPreferences();cur.display.glassTransparency=20;cur.display.glassBlur=17;cur.display.showHomeNews=false;cur.display.palette='comfort';
  cur.display.homeBackground={...cur.display.homeBackground,intervalSeconds:60};cur.notifications.chatSound=true;
  const {glassTransparency,glassBlur,showHomeNews,homeBackground,palette,...legacy}=cur.display;
  const updated=mergePreferencesPatch(cur,preferencesPatchSchema.parse({display:legacy}));
  assert.deepEqual(updated,cur);
  const reset=mergePreferencesPatch(updated,preferencesPatchSchema.parse({display:{...updated.display,glassTransparency:null,glassBlur:null}}));
  assert.equal(reset.display.glassTransparency,null);assert.equal(reset.display.glassBlur,null);
  assert.equal(reset.display.showHomeNews,false);assert.equal(reset.display.palette,'comfort');assert.equal(reset.display.homeBackground.intervalSeconds,60);assert.equal(reset.notifications.chatSound,true);
});
