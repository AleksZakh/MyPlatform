import test from 'node:test';
import assert from 'node:assert/strict';
import { RELEASE_NEWS, releaseNewsInput } from '../../shared/utils/space-release-news';
import { parseNewsInput } from '../../shared/utils/space-news';
test('six starter news items use unique stable keys, legal text and domain-only audience',()=>{
  assert.equal(RELEASE_NEWS.length,6);
  assert.equal(new Set(RELEASE_NEWS.map(p=>p.key)).size,RELEASE_NEWS.length);
  assert.equal(new Set(RELEASE_NEWS.map(p=>p.title)).size,RELEASE_NEWS.length);
  assert.equal(RELEASE_NEWS.filter(p=>p.isPinned).length,1);
  for(const p of RELEASE_NEWS){
    assert.match(p.key,/^[a-z0-9-]{1,120}$/);
    const validated=parseNewsInput(releaseNewsInput(p));assert.ok(validated);
    assert.equal(validated.audience,'EMPLOYEES');assert.equal(validated.category,'UPDATE');assert.equal(validated.publishAt,null);
    assert.equal(validated.status,'PUBLISHED');assert.equal(validated.departmentId,null);
  }
});
