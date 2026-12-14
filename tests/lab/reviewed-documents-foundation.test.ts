import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { REVIEWED_DOCUMENTS_RESOURCE, REVIEWED_DOCUMENTS_TAB, REVIEWED_DOCUMENT_TYPES, REVIEWED_DOCUMENT_STATUSES } from '../../shared/lab-reviewed-documents/catalog';
import { normalizeReviewDate } from '../../shared/lab-reviewed-documents/date';
import { pageAccess, hasPageResourceAccess, labPageResources } from '../../shared/utils/page-access';
import { assignableActions } from '../../server/services/access-catalog';
import { desiredPermission, liveRoles } from '../../shared/access/live-policy';
import type { AccessRow } from '../../shared/types/access-management';

const labRule = () => {
  const rule = pageAccess('/departments/lab');
  assert.ok(rule && 'resources' in rule);
  return rule;
};

test('RRD is the second laboratory tab; all old tabs retain their identity and order', () => {
  const source = readFileSync('app/pages/departments/lab/index.vue', 'utf8');
  const tabs = source.slice(source.indexOf('const baseTabs = ['), source.indexOf('return baseTabs;'));
  assert.ok(tabs.indexOf("slot: 'incomingInspection'") < tabs.indexOf('slot: REVIEWED_DOCUMENTS_TAB'));
  assert.ok(tabs.indexOf('slot: REVIEWED_DOCUMENTS_TAB') < tabs.indexOf("slot: 'handbook'"));
  assert.ok(tabs.indexOf("slot: 'handbook'") < tabs.indexOf("slot: 'eventsLog'"));
  assert.match(source, new RegExp(`<template #${REVIEWED_DOCUMENTS_TAB}>\\s*<ResourceGate v-if="activeTab === REVIEWED_DOCUMENTS_TAB" :resource="REVIEWED_DOCUMENTS_RESOURCE" view-endpoint="/api/lab/reviewed-documents/open"><ReviewWorkspace /></ResourceGate>`));
});

test('legacy laboratory viewers do not depend on the new resource existing', async () => {
  const called: string[] = [];
  assert.equal(await hasPageResourceAccess(labRule(), async key => {
    called.push(key);
    if (key === REVIEWED_DOCUMENTS_RESOURCE) throw new Error('not migrated');
    return { allowed: key === 'lab.sampling-tests' };
  }), true);
  assert.deepEqual(called, labPageResources);
});

test('RRD-only viewers can reach the laboratory; unauthorized viewers remain denied', async () => {
  assert.equal(await hasPageResourceAccess(labRule(), async key => ({ allowed: key === REVIEWED_DOCUMENTS_RESOURCE })), true);
  assert.equal(await hasPageResourceAccess(labRule(), async () => ({ allowed: false })), false);
  await assert.rejects(hasPageResourceAccess(labRule(), async key => {
    if (key === REVIEWED_DOCUMENTS_RESOURCE) throw new Error('unavailable');
    return { allowed: false };
  }), /unavailable/);
});

test('other departments keep existing route policies', () => {
  assert.deepEqual(pageAccess('/departments/diagnostic', { module: 'structures' }), { resources: ['diagnostic.structures'] });
  assert.deepEqual(pageAccess('/departments/upts'), { upts: true });
  assert.deepEqual(pageAccess('/departments/ointo'), { resources: ['ointo.section'] });
  assert.deepEqual(pageAccess('/departments/lab/sampling'), { resources: ['lab.sampling-tests'] });
});

test('the workspace offers explicit VIEW, CREATE, UPDATE and DELETE permissions, excluded from role template grants', () => {
  assert.deepEqual(assignableActions({ key: REVIEWED_DOCUMENTS_RESOURCE, type: 'FEATURE' }), ['VIEW','CREATE','UPDATE','DELETE']);
  const row = { key: REVIEWED_DOCUMENTS_RESOURCE, type: 'FEATURE' } as AccessRow;
  for (const role of liveRoles) {
    for (const action of ['VIEW', 'CREATE', 'UPDATE', 'DELETE'] as const) {
      assert.equal(desiredPermission(row, action, role.rights), null);
    }
  }
});

test('resource migration is additive and has no grants or domain data tables', () => {
  const sql = readFileSync('prisma/migrations/20261211110000_lab_reviewed_documents_workspace/migration.sql', 'utf8');
  assert.ok(sql.includes(`'${REVIEWED_DOCUMENTS_RESOURCE}'`));
  const targets = [...sql.matchAll(/INSERT INTO (\w+)/gi)].map(m => m[1]);
  assert.deepEqual(targets, ['access_resources', 'department_resources']);
  assert.doesNotMatch(sql, /\b(?:DELETE\s+FROM|UPDATE\s+\w+\s+SET|DROP\s+TABLE|CREATE\s+TABLE|ALTER\s+TABLE)\b/i);
});

test('short dates normalize day/month and explicit years are retained', () => {
  for (const input of ['2/02', '2/2', '02/2', '02/02', '2.02', '2-02']) {
    assert.deepEqual(normalizeReviewDate(input, 2026), { iso: '2026-02-02', display: '02.02.2026' });
  }
  assert.deepEqual(normalizeReviewDate('02.02.2026', 2027), { iso: '2026-02-02', display: '02.02.2026' });
  assert.deepEqual(normalizeReviewDate('29/02/2000', 2026), { iso: '2000-02-29', display: '29.02.2000' });
  assert.deepEqual(normalizeReviewDate('29/02', 2028), { iso: '2028-02-29', display: '29.02.2028' });
});

test('impossible dates, malformed and invalid years are rejected', () => {
  for (const input of ['31/02', '29/02', '31/04', '0/12', '3/13', '29/02/1900', '01/01/0000', '1/2.2026', '1/2/26', '2026-02-01', '']) {
    assert.equal(normalizeReviewDate(input, 2026), null, input);
  }
  assert.equal(normalizeReviewDate('2/02', 0), null);
  assert.equal(normalizeReviewDate('2/02', NaN), null);
});

test('initial dictionary specification contains exactly twelve distinct codes and two customer-approved statuses', () => {
  assert.deepEqual(REVIEWED_DOCUMENT_TYPES.map(x => x.code), ['БСТ','РАСТВ','ЦПС','АБС','ЩПС','ТК','ТР','ППР','УГ','ОМС','АГБС','РРК']);
  assert.equal(new Set(REVIEWED_DOCUMENT_TYPES.map(x => x.code)).size, 12);
  assert.deepEqual(REVIEWED_DOCUMENT_STATUSES.map(x => x.key), ['RECOMMENDED','NOT_RECOMMENDED']);
});
