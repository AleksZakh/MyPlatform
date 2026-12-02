import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultPreferences, normalizePreferences, preferencesPatchSchema, mergePreferencesPatch } from '../../shared/utils/user-preferences';

test('legacy profile receives frosted default without losing palette or notifications', () => {
  const p = normalizePreferences({ display: { theme: 'dark', palette: 'comfort' }, notifications: { chatSound: true }, labRecent: { plp: ['A'] } });
  assert.equal(p.display.glassStyle, 'frosted');
  assert.equal(p.display.theme, 'dark'); assert.equal(p.display.palette, 'comfort');
  assert.equal(p.notifications.chatSound, true); assert.deepEqual(p.labRecent, { plp: ['A'] });
});
test('only three fixed surface modes are accepted', () => {
  for (const glassStyle of ['solid','frosted','deep']) assert.ok(preferencesPatchSchema.safeParse({display: {glassStyle}}).success);
  for (const glassStyle of ['other','url(https://example.com)',null,99]) assert.equal(preferencesPatchSchema.safeParse({display: {glassStyle}}).success,false);
});
test('saving a full display draft preserves all unrelated settings', () => {
  const current=defaultPreferences(); current.display.palette='comfort'; current.display.theme='dark'; current.notifications.chatSound=true;
  const update=mergePreferencesPatch(current, preferencesPatchSchema.parse({display: {...current.display, glassStyle:'deep'}}));
  assert.deepEqual(update.display, {...current.display,glassStyle:'deep'}); assert.deepEqual(update.notifications,current.notifications);
});
test('older clients without Glass do not reset the chosen surface', () => {
  const current=defaultPreferences(); current.display.glassStyle='deep'; current.display.palette='comfort';
  const update=mergePreferencesPatch(current,preferencesPatchSchema.parse({display:{...current.display,glassStyle:undefined,theme:'dark'}}));
  assert.equal(update.display.glassStyle,'deep'); assert.equal(update.display.palette,'comfort'); assert.equal(update.display.theme,'dark');
  assert.equal(mergePreferencesPatch(current,preferencesPatchSchema.parse({notifications:{success:false}})).display.glassStyle,'deep');
});
