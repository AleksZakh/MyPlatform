import test from 'node:test';
import assert from 'node:assert/strict';
import { SPACE_PALETTE_IDS } from '../../shared/utils/space-palettes';
import { defaultPreferences, normalizePreferences, preferencesPatchSchema, mergePreferencesPatch } from '../../shared/utils/user-preferences';

test('legacy display preserves settings and defaults to classic', () => {
  const p = normalizePreferences({ display: { theme: 'dark', density: 'comfortable' }, notifications: { chatSound: true }, labRecent: { plp: ['A'] } });
  assert.equal(p.display.palette, 'classic'); assert.equal(p.display.theme, 'dark'); assert.equal(p.display.density, 'comfortable'); assert.equal(p.notifications.chatSound, true); assert.deepEqual(p.labRecent, { plp: ['A'] });
});
test('palette values accepted, arbitrary inputs rejected', () => {
  for (const palette of SPACE_PALETTE_IDS) assert.ok(preferencesPatchSchema.safeParse({ display: { palette } }).success);
  for (const palette of ['other', 'url(https://example.com)', 42, null]) assert.equal(preferencesPatchSchema.safeParse({ display: { palette } }).success, false);
});
test('older clients do not overwrite saved palette, and unrelated settings survive', () => {
  const p = defaultPreferences(); p.display.palette = 'comfort'; p.notifications.chatSound = true;
  const updated = mergePreferencesPatch(p, preferencesPatchSchema.parse({ display: { ...p.display, palette: undefined, theme: 'dark' } }));
  assert.equal(updated.display.palette, 'comfort'); assert.equal(updated.display.theme, 'dark'); assert.equal(updated.notifications.chatSound, true);
  assert.equal(mergePreferencesPatch(p, preferencesPatchSchema.parse({ notifications: { success: false } })).display.palette, 'comfort');
  assert.equal(mergePreferencesPatch(p, preferencesPatchSchema.parse({ display: { ...p.display, palette: 'graphite' } })).display.palette, 'graphite');
  assert.deepEqual(updated.display, { ...p.display, theme: 'dark' });
});
