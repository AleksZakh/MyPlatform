import type { DirectoryUser } from '../services/ad-directory.service';
import { OINTO_TITLE } from '../../shared/ointo';

function nameParts(value: string): string[] {
  return value.normalize('NFKC').trim().toLocaleLowerCase('ru-RU')
    .replace(/ё/g, 'е').split(/\s+/).filter(Boolean);
}

/**
 * The assignment is supplied by the department configuration, not inferred from
 * a job title. AD currently caches neither a department head nor a manager link.
 * Accept either name order and an optional patronymic, but never fuzzy matches
 * or an arbitrary first namesake. Return only the public card fields.
 */
export function resolveDepartmentManager(
  users: readonly Pick<DirectoryUser, 'fullName' | 'accountDisabled'>[],
  configuredName: string,
): { name: string; avatar: string } {
  const expected = nameParts(configuredName);
  const matches = expected.length >= 2 ? users.filter(user => {
    if (user.accountDisabled || !user.fullName) return false;
    const actual = nameParts(user.fullName);
    return expected.every(part => actual.includes(part));
  }) : [];
  return {
    name: matches.length === 1 ? matches[0]!.fullName.trim().replace(/\s+/g, ' ') : configuredName,
    avatar: '',
  };
}

/** AD stores department and position, not a reliable explicit head relation. */
function normalizeDepartmentText(value: string | null | undefined): string {
  return (value ?? '').normalize('NFKC').toLocaleLowerCase('ru-RU')
    .replace(/ё/g, 'е').replace(/[‐‑‒–—−]/g, '-').replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ').trim();
}

const ointoNames = new Set([
  normalizeDepartmentText(OINTO_TITLE),
  'отдел инженерно-технического обеспечения (оинто)',
  'оинто (отдел инженерно-технического обеспечения)',
  'оинто',
]);
const ointoHeadPositions = new Set([
  'начальник отдела', 'руководитель отдела',
  'начальник оинто', 'руководитель оинто',
  'начальник отдела инженерно-технического обеспечения',
  'руководитель отдела инженерно-технического обеспечения',
  'начальник отдела инженерно-технического обеспечения (оинто)',
  'руководитель отдела инженерно-технического обеспечения (оинто)',
]);

type OintoDirectoryUser = Pick<DirectoryUser, 'department' | 'position' | 'fullName' | 'accountDisabled'>;

/** Never guess the head by seniority or choose one of several candidates. */
export function resolveOintoDirectory(users: readonly OintoDirectoryUser[]): {
  manager: { name: string; avatar: string } | null;
  employeeCount: number | null;
} {
  const members = users.filter(user => ointoNames.has(normalizeDepartmentText(user.department)));
  const active = members.filter(user => !user.accountDisabled);
  const heads = active.filter(user => user.fullName?.trim() && ointoHeadPositions.has(normalizeDepartmentText(user.position)));
  return {
    manager: heads.length === 1 ? { name: heads[0]!.fullName.trim().replace(/\s+/g, ' '), avatar: '' } : null,
    employeeCount: members.length ? active.length : null,
  };
}
