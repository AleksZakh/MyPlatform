import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SECTIONS, buildComingSoonAudit } from '../../server/services/coming-soon-audit.mjs';
import { BOARD_SIZES, secondsForSize } from '../../app/lib/coming-soon/pairs.mjs';
const path = '/departments/it/wiki';

test('all ten current wrappers create a visit event with server-known section and path', () => {
  assert.equal(Object.keys(SECTIONS).length, 10);
  for (const [path, section] of Object.entries(SECTIONS)) {
    const e = buildComingSoonAudit({ kind:'visit',path });
    assert.equal(e.audit.action,'PLACEHOLDER_VIEW');
    assert.equal(e.audit.category,'SYSTEM');
    assert.equal(e.audit.resourceKey,'system.coming-soon');
    assert.equal(e.audit.result,'SUCCESS');
    assert.deepEqual(e.audit.afterData,{path,section});
    assert.ok(e.audit.note.includes(section));
    assert.ok(e.audit.note.includes(path));
  }
});
test('game audit uses actual time limit from game logic for every board size', () => {
  for (const size of BOARD_SIZES) {
    const e = buildComingSoonAudit({kind:'game_start',path,size});
    assert.equal(e.audit.action,'GAME_START');
    assert.equal(e.audit.afterData.size,size);
    assert.equal(e.audit.afterData.pairs,size*size/2);
    assert.equal(e.audit.afterData.timeLimitSeconds,secondsForSize(size));
    assert.ok(e.audit.note.includes(`${size}×${size}`));
    assert.ok(e.audit.afterData.difficulty);
  }
});
test('rejects unknown and non-placeholder routes, arbitrary paths and prototype names', () => {
  for (const path of ['/','/admin/audit-log','/departments/upts','/departments/it/wiki?secret=1','__proto__','constructor',null,5])
    assert.equal(buildComingSoonAudit({kind:'visit',path}),null);
});
test('rejects client-supplied identity, timestamps, labels, status and other extras', () => {
  for (const extra of [{actorUserId:1},{userId:1},{timestamp:'2026-01-01'},{note:'arbitrary'},{result:'SUCCESS'},{section:'spoof'},{size:4}])
    assert.equal(buildComingSoonAudit({kind:'visit',path,...extra}),null);
  assert.equal(buildComingSoonAudit({kind:'game_start',path,size:4,timeLimitSeconds:1}),null);
});
test('rejects invalid sizes and unsupported event kinds', () => {
  for (const size of [undefined,null,0,3,12,'4',{},NaN])
    assert.equal(buildComingSoonAudit({kind:'game_start',path,size}),null);
  for (const kind of ['finish','flip','restart','select','LOGIN',null])
    assert.equal(buildComingSoonAudit({kind,path}),null);
  for (const body of [null,{},[],1,'hello']) assert.equal(buildComingSoonAudit(body),null);
});
test('client sends one visit on mount and start only after newRound, including restarts', () => {
  const page = readFileSync(new URL('../../app/components/coming-soon/UnderConstruction.vue',import.meta.url),'utf8');
  const game = readFileSync(new URL('../../app/components/coming-soon/PairGame.vue',import.meta.url),'utf8');
  assert.match(page,/onMounted\(\(\) => \{[\s\S]*?void recordEvent\('visit'\)/);
  assert.match(page,/<PairGame @start="recordGameStart"/);
  assert.match(page,/retry: 0, keepalive: true/);
  assert.match(game,/function start\(\) \{[\s\S]*?newRound\(size.value, clock.value\)[\s\S]*?emit\('start', round.value.size\)/);
  assert.equal((game.match(/emit\('start'/g)||[]).length,1);
});
test('endpoint authenticates and authorizes before writing audit with server identity', () => {
  const api=readFileSync(new URL('../../server/api/coming-soon/events.post.ts',import.meta.url),'utf8');
  assert.ok(api.indexOf('await getAccessActor(event)') < api.indexOf('await writeAuditEvent('));
  assert.ok(api.indexOf('await requirePermission(') < api.indexOf('await writeAuditEvent('));
  assert.match(api,/buildComingSoonAudit\(await workBody\(event\)\)/);
  assert.match(api,/actorUserId: user.id/);
  assert.match(api,/externalSessionRevoked/);
});
