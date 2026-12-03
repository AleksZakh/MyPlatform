import test from 'node:test';
import assert from 'node:assert/strict';
import { automaticEmailEnabled } from '../../shared/utils/automatic-email-preference.ts';

test('old and absent profiles keep current delivery behavior', () => {
  for (const data of [undefined, null, {}, { notifications: {} }, {notifications:{chatSound:false,chatPopup:false}}]) assert.equal(automaticEmailEnabled(data), true);
});
test('saved opt-out is independent of display, sounds and popup settings', () => {
  assert.equal(automaticEmailEnabled({display:{glassStyle:'deep'},notifications:{emailNotifications:false,chatSound:true,chatPopup:true}}),false);
});
test('re-enabled delivery and unrelated invalid data', () => {
  assert.equal(automaticEmailEnabled({notifications:{emailNotifications:true}}),true);
  assert.equal(automaticEmailEnabled({display:'invalid',notifications:{emailNotifications:false}}),false);
});
test('malformed values are not interpreted as a valid opt-out', () => {
  for (const value of [0, null, 'false', {}, []]) assert.equal(automaticEmailEnabled({notifications:{emailNotifications:value}}),true);
});
