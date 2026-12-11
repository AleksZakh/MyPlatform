import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { configuredLabGroups, isLabGroupName, summarizeLabDirectory, unavailableLabDirectory } from '../../server/utils/lab-department-directory';
const user = (id: string, position = 'Инженер', department = 'УЛК', disabled = false) => ({ directoryObjectId: id, fullName: `Сотрудник ${id}`, position, department, accountDisabled: disabled });

test('ULK group naming includes regional forms and avoids unrelated substrings', () => {
  for (const n of ['УЛК','УЛК_РЦ_1','РЦ-ОЛК','ГЛК-Юг','ULK-RC2','Управление лабораторного контроля','Группа лабораторного контроля']) assert.equal(isLabGroupName(n), true, n);
  for (const n of ['УПТС','ОДИС','ОИНТО','кулк','УЛКадры','DIAGNOSTIC']) assert.equal(isLabGroupName(n), false, n);
});
test('explicit group names replace auto-selection, with normalized case and spacing', () => {
  const names = configuredLabGroups('  РЦ Север ; УЛК ; улк ');
  assert.deepEqual(names, ['рц север','улк']);
  assert.equal(isLabGroupName('РЦ Север',names),true);
  assert.equal(isLabGroupName('ГЛК-Юг',names),false);
});
test('unique active AD identities, no duplicate employees across regional groups', () => {
  assert.deepEqual(summarizeLabDirectory([user('A'),user('a'),user('B','Инженер','РЦ'),user('C','Инженер','РЦ',true)]),{employeeCount:2,manager:null});
  assert.throws(()=>summarizeLabDirectory([user('')]),/GUID_MISSING/);
});
test('head is central ULK head from AD, not regional or department head', () => {
  const head=user('1','Начальник управления лабораторного контроля');
  assert.deepEqual(summarizeLabDirectory([head,user('2','Начальник управления','РЦ'),user('3','Начальник отдела','ОЛК')]),{employeeCount:3,manager:{name:'Сотрудник 1',avatar:''}});
  assert.equal(summarizeLabDirectory([user('1','Руководитель управления'),user('2','Руководитель УЛК')]).manager,null);
  assert.equal(summarizeLabDirectory([user('1','Руководитель УЛК','УЛК',true)]).manager,null);
  assert.equal(summarizeLabDirectory([user('1','Начальник управления')]).manager?.name,'Сотрудник 1');
});
test('unavailable AD is not presented as zero or a hard-coded head', () => {
  assert.deepEqual(unavailableLabDirectory(),{employeeCount:null,manager:null});
  assert.deepEqual(summarizeLabDirectory([]),{employeeCount:0,manager:null});
});
test('card links use real tabs, new names and correct icon; permission gate stays', () => {
  const card=readFileSync('server/api/departments.get.ts','utf8');
  const page=readFileSync('app/pages/departments/lab/index.vue','utf8');
  assert.match(card,/Лабораторный контроль \(УЛК\)/);
  assert.match(card,/employeeCount: lab.employeeCount/);
  assert.match(card,/manager: lab.manager/);
  assert.match(card,/module=incomingInspection/);
  assert.match(card,/module=\$\{REVIEWED_DOCUMENTS_TAB\}/);
  assert.match(card,/module=handbook/);
  assert.match(page,/route.query.module/);
  assert.match(page,/router.replace/);
  assert.match(page,/label: 'Справочник УЛК'/);
  assert.match(page,/icon: 'streamline-freehand-color:office-stamp-document'/);
  assert.match(page,/<ResourceGate[^>]*:resource="REVIEWED_DOCUMENTS_RESOURCE"[^>]*>/);
});
