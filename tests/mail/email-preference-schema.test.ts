import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultPreferences, normalizePreferences, preferencesPatchSchema, mergePreferencesPatch } from '../../shared/utils/user-preferences';

test('existing profiles default to mail enabled',()=>{
 const original=defaultPreferences();
 const {emailNotifications:_,...oldNotifications}=original.notifications;
 assert.equal(normalizePreferences({...original,notifications:oldNotifications}).notifications.emailNotifications,true);
});
test('partial PATCH preserves other notification and display preferences',()=>{
 const original=defaultPreferences();
 original.notifications.chatSound=true;
 original.notifications.emailNotifications=false;
 const patch=preferencesPatchSchema.parse({notifications:{chatPopup:false}});
 const next=mergePreferencesPatch(original,patch);
 assert.equal(next.notifications.emailNotifications,false);
 assert.equal(next.notifications.chatSound,true);
 assert.equal(next.notifications.chatPopup,false);
 assert.deepEqual(next.display,original.display);
});
test('user can disable and restore email without altering other preferences',()=>{
 const original=defaultPreferences();
 const disabled=mergePreferencesPatch(original,preferencesPatchSchema.parse({notifications:{emailNotifications:false}}));
 assert.equal(disabled.notifications.emailNotifications,false);
 assert.equal(mergePreferencesPatch(disabled,preferencesPatchSchema.parse({notifications:{emailNotifications:true}})).notifications.emailNotifications,true);
 assert.equal(defaultPreferences().notifications.emailNotifications,true);
});
test('identity and non-boolean values rejected',()=>{
 assert.equal(preferencesPatchSchema.safeParse({notifications:{emailNotifications:'false'}}).success,false);
 assert.equal(preferencesPatchSchema.safeParse({userId:42,notifications:{emailNotifications:false}}).success,false);
});
