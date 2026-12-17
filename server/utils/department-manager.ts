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

// Classify only explicit, unambiguous AD department labels. This never grants access.
const engineering = 'отдел инженерно-технического обеспечения';
const information = 'отдел информационных технологий';
const informationLegacy = 'отдел информационно-технического обеспечения';
const namedForms = (name:string,abbr:string) => [name, name+' ('+abbr+')', abbr+' ('+name+')'];
const engineeringNames = new Set([
  normalizeDepartmentText(OINTO_TITLE), 'оинто',
  ...namedForms(engineering,'оинто'), ...namedForms(engineering,'оито'),
  'управление транспортно-технического обеспечения, '+engineering,
]);
const itNames = new Set([
  'оит', ...namedForms(information,'оит'), ...namedForms(informationLegacy,'оито'),
  ...namedForms(informationLegacy,'оит'),
]);

type OintoDirectoryUser = Pick<DirectoryUser, 'department' | 'position' | 'fullName' | 'accountDisabled'>;
function directorySummary(users:readonly OintoDirectoryUser[], names:ReadonlySet<string>, headTitles:string[]){
  const members=users.filter(u=>names.has(normalizeDepartmentText(u.department)));
  const active=members.filter(u=>!u.accountDisabled);
  const titles=new Set(['начальник отдела','руководитель отдела',
    ...headTitles.map(title=>title.replace(/^отдел /,'отдела ')).flatMap(title=>['начальник '+title,'руководитель '+title])]);
  const heads=active.filter(u=>u.fullName?.trim() && titles.has(normalizeDepartmentText(u.position)));
  return {
    manager:heads.length===1?{name:heads[0]!.fullName.trim().replace(/\s+/g,' '),avatar:''}:null,
    employeeCount:members.length?active.length:null,
  };
}

export function resolveOintoDirectory(users:readonly OintoDirectoryUser[]){
  return directorySummary(users,engineeringNames,['оинто','оито',...engineeringNames]);
}
export function resolveItDirectory(users:readonly OintoDirectoryUser[]){
  return directorySummary(users,itNames,['оито',...itNames]);
}
