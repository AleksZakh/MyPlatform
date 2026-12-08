import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Prisma } from '@prisma/client';
import { planCompletionBlock } from '../server/services/diagnostic/plan-completion-rule';

const manual = { factFinish: null, autoCompleteHours: null };

test('Назначенную работу без автозавершения можно закрыть вручную, в том числе после срока и после импорта', () => {
  for (const status of ['unplanned', 'planned', 'scheduled', 'in_progress', 'overdue', 'unknown', ''])
    assert.equal(planCompletionBlock({ ...manual, status }), null, status);
});

test('Завершение защищено и по статусу, и по фактической дате', () => {
  assert.ok(planCompletionBlock({ ...manual, status: ' COMPLETED ' }));
  assert.ok(planCompletionBlock({ ...manual, status: 'unknown', factFinish: new Date('2026-01-10') }));
});

test('Ноль часов автозавершения сохраняет правила для автоматически закрываемой работы', () => {
  const auto = { factFinish: null, autoCompleteHours: new Prisma.Decimal(0) };
  for (const status of ['in_progress', 'active', 'performed'])
    assert.equal(planCompletionBlock({ ...auto, status }), null);
  for (const status of ['planned', 'unknown', 'overdue', 'completed'])
    assert.ok(planCompletionBlock({ ...auto, status }));
});
