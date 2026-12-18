import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveOintoDirectory } from '../server/utils/department-manager';
import { OINTO_TITLE, OINTO_PATH, OINTO_RESOURCE, OINTO_SECTIONS, ointoSection } from '../shared/ointo';
import { pageAccess } from '../shared/utils/page-access';
import { usesContainedPage } from '../shared/utils/contained-pages';
import { departmentPages, breadcrumbs } from '../shared/navigation/catalog';
import { assignableActions } from '../server/services/access-catalog';
import { usagePage, usageTargetLabel } from '../shared/usage';

const person = (fullName: string, position: string | null, department: string | null = OINTO_TITLE, accountDisabled = false) => ({ fullName, position, department, accountDisabled });

test('Head and count come from active employees in the exact AD department', () => {
  assert.deepEqual(resolveOintoDirectory([
    person('Тестов Иван Иванович', 'Начальник отдела', '  ОТДЕЛ инженерно–технического   обеспечения  '),
    person('Тестова Анна', 'Инженер', 'ОИНТО'),
    person('Заместитель', 'Заместитель начальника отдела'),
    person('Уволенный', 'Начальник отдела', OINTO_TITLE, true),
    person('Другой руководитель', 'Начальник отдела', 'Другой отдел'),
    person('Смежное подразделение', 'Начальник отдела', 'Отдел поддержки ОИНТО'),
  ]), { manager: { name: 'Тестов Иван Иванович', avatar: '' }, employeeCount: 3 });
});

test('No head is guessed from an empty cache, deputy, missing name or ambiguous data', () => {
  assert.deepEqual(resolveOintoDirectory([]), { manager: null, employeeCount: null });
  assert.deepEqual(resolveOintoDirectory([person('A', 'Заместитель руководителя отдела')]), { manager: null, employeeCount: 1 });
  assert.deepEqual(resolveOintoDirectory([person('A', 'Начальник отдела'), person('B', 'Руководитель ОИНТО')]), { manager: null, employeeCount: 2 });
  assert.deepEqual(resolveOintoDirectory([person('  ', 'Начальник отдела')]), { manager: null, employeeCount: 1 });
  assert.deepEqual(resolveOintoDirectory([person('A', 'Начальник отдела', OINTO_TITLE, true)]), { manager: null, employeeCount: 0 });
  assert.equal(resolveOintoDirectory([person('A', 'Руководитель отдела инженерно-технического обеспечения', 'ОИНТО')]).manager?.name, 'A');
});

test('Tabs, deep links, contained layout and permission use one section identity', () => {
  assert.deepEqual(OINTO_SECTIONS.map(section => section.label), ['Реестр оборудования', 'Метрология', 'Поступление', 'Выдача', 'Инвентаризация', 'Справочники']);
  for (const section of OINTO_SECTIONS) {
    assert.equal(ointoSection(section.key), section.key);
    assert.deepEqual(pageAccess(OINTO_PATH, { module: section.key }), { resources: [OINTO_RESOURCE] });
  }
  assert.equal(ointoSection(['inventory']), 'registry');
  assert.equal(ointoSection('invalid'), 'registry');
  assert.equal(ointoSection(undefined), 'registry');
  assert.deepEqual(pageAccess(`${OINTO_PATH}/`), { resources: [OINTO_RESOURCE] });
  assert.deepEqual(pageAccess(`${OINTO_PATH}/projects`), { resources: [OINTO_RESOURCE] });
  assert.equal(pageAccess(`${OINTO_PATH}-other`), null);
  assert.deepEqual(assignableActions({ key: OINTO_RESOURCE, type: 'SECTION' }), ['VIEW']);
  assert.equal(usesContainedPage(`${OINTO_PATH}/`), true);
  assert.deepEqual(departmentPages.find(page => page.key === 'ointo'), { key: 'ointo', label: OINTO_TITLE, to: OINTO_PATH });
  assert.deepEqual(breadcrumbs(OINTO_PATH, {}).at(-1), { label: OINTO_TITLE, to: OINTO_PATH });
  assert.equal(usagePage(`${OINTO_PATH}?module=issue`), OINTO_PATH);
  assert.equal(usageTargetLabel(OINTO_PATH), OINTO_TITLE);
});
