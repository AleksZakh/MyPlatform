import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HOME_BACKGROUND_IDS, HOME_BACKGROUND_SLIDES, defaultHomeBackground, homeBackgroundIndex,
  animateHomeBackground, rotateHomeBackground, nextHomeBackgroundIndex,
} from '../../shared/utils/home-background';
import { defaultPreferences, normalizePreferences, preferencesPatchSchema, mergePreferencesPatch } from '../../shared/utils/user-preferences';

test('catalogue and initial frame use stable IDs; default is 30 seconds', () => {
  assert.deepEqual(HOME_BACKGROUND_SLIDES.map(x => x.id), [...HOME_BACKGROUND_IDS]);
  assert.equal(defaultHomeBackground().intervalSeconds, 30);
  assert.equal(homeBackgroundIndex('laboratory'), 4);
});
test('sequential slideshow wraps around', () => {
  let current = 0;
  const next = [];
  for (let i = 0; i < 5; i++) { current = nextHomeBackgroundIndex(current, 5, 'sequential'); next.push(current); }
  assert.deepEqual(next, [1, 2, 3, 4, 0]);
});
test('random mode never repeats immediately and can reach all other frames', () => {
  for (let current = 0; current < 5; current++) {
    const choices = Array.from({ length: 4 }, (_, i) => nextHomeBackgroundIndex(current, 5, 'random', () => (i + .5) / 4));
    assert.equal(new Set(choices).size, 4);
    assert.ok(choices.every(x => x >= 0 && x < 5 && x !== current));
  }
});
test('OS reduced motion controls animation, not rotation', () => {
  assert.equal(animateHomeBackground('system', true), false);
  assert.equal(animateHomeBackground('system', false), true);
  assert.equal(animateHomeBackground('on', true), true);
  assert.equal(animateHomeBackground('off', false), false);
  assert.equal(rotateHomeBackground(defaultHomeBackground(), false, false), true);
});
test('fixed mode, high contrast and hidden document do not rotate', () => {
  assert.equal(rotateHomeBackground({ ...defaultHomeBackground(), enabled: false }, false, false), false);
  assert.equal(rotateHomeBackground(defaultHomeBackground(), true, false), false);
  assert.equal(rotateHomeBackground(defaultHomeBackground(), false, true), false);
});
test('legacy profile keeps appearance and notification values and obtains defaults', () => {
  const p = normalizePreferences({ display: { theme: 'dark', textSize: 'large' }, notifications: { success: false }, labRecent: { plp: ['A'] } });
  assert.equal(p.display.theme, 'dark');
  assert.equal(p.display.textSize, 'large');
  assert.equal(p.notifications.success, false);
  assert.deepEqual(p.labRecent, { plp: ['A'] });
  assert.deepEqual(p.display.homeBackground, defaultHomeBackground());
});
test('all interval options accepted; invalid interval, mode and image rejected', () => {
  for (const intervalSeconds of [10, 30, 60, 120]) assert.ok(preferencesPatchSchema.safeParse({ display: { homeBackground: { intervalSeconds } } }).success);
  for (const homeBackground of [{ intervalSeconds: 0 }, { intervalSeconds: 9 }, { fixedSlide: 'https://example.com/a' }, { order: 'invalid' }, { enabled: 'true' }, { animation: 'invalid' }, { unknown: true }]) {
    assert.equal(preferencesPatchSchema.safeParse({ display: { homeBackground } }).success, false);
  }
});
test('saving preserves background on older clients and unrelated updates', () => {
  const p = defaultPreferences();
  p.display.homeBackground = { enabled: false, intervalSeconds: 120, order: 'random', fixedSlide: 'laboratory', animation: 'off', zoom: false };
  const old = preferencesPatchSchema.parse({ display: { theme: 'dark' } });
  assert.equal(old.display?.homeBackground, undefined);
  const saved = mergePreferencesPatch(p, old);
  assert.equal(saved.display.theme, 'dark');
  assert.deepEqual(saved.display.homeBackground, p.display.homeBackground);
  assert.deepEqual(mergePreferencesPatch(p, preferencesPatchSchema.parse({ notifications: { success: false } })).display.homeBackground, p.display.homeBackground);
  const modified = mergePreferencesPatch(p, preferencesPatchSchema.parse({ display: { ...p.display, homeBackground: { ...p.display.homeBackground, enabled: true } } }));
  assert.equal(modified.display.homeBackground.enabled, true);
});
