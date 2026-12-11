// Card metadata only. Never use these name rules to grant permissions.
export interface LabDirectoryPerson {
  directoryObjectId: string | null;
  fullName: string;
  department: string | null;
  email?: string | null;
  position: string | null;
  accountDisabled: boolean;
}
export type LabDirectorySummary = { employeeCount: number | null; manager: { name: string; avatar: string } | null };
export const unavailableLabDirectory = (): LabDirectorySummary => ({ employeeCount: null, manager: null });

const normalize = (value: string | null | undefined) => (value ?? '').normalize('NFKC').toLocaleLowerCase('ru-RU').replace(/ё/g, 'е').replace(/[‐‑‒–—−]/g, '-').replace(/\s+/g, ' ').trim();
export const labAdditionalDepartment = 'Отдел лабораторного контроля';
export function isLabAdditionalDepartment(name: string | null | undefined): boolean {
  return normalize(name) === normalize(labAdditionalDepartment);
}
export const labGroupSearchTerms = ['УЛК', 'ОЛК', 'ГЛК', 'ULK', 'OLK', 'GLK', 'лаборатор'] as const;
export function configuredLabGroups(value: string | undefined): string[] {
  return [...new Set((value ?? '').split(';').map(normalize).filter(Boolean))];
}
export function isLabGroupName(name: string, explicit: readonly string[] = []): boolean {
  const n = normalize(name);
  if (isLabAdditionalDepartment(n)) return true;
  if (explicit.length) return explicit.includes(n);
  return /(?:^|[^\p{L}\p{N}])(?:улк|олк|глк|ulk|olk|glk)(?=$|[^\p{L}]|[0-9])/u.test(n)
    || /(?:управление|отдел|группа) лабораторного контроля/u.test(n);
}
const centralDepartments = new Set(['улк', 'управление лабораторного контроля', 'управление лабораторного контроля (улк)', 'улк (управление лабораторного контроля)', 'лабораторный контроль (улк)']);
const explicitHeadTitles = new Set(['начальник улк', 'руководитель улк', 'начальник управления лабораторного контроля', 'руководитель управления лабораторного контроля', 'начальник управления лабораторного контроля (улк)', 'руководитель управления лабораторного контроля (улк)']);
const genericHeadTitles = new Set(['начальник управления', 'руководитель управления']);
const centralOlKDepartments = new Set(['олк', 'отдел лабораторного контроля', 'отдел лабораторного контроля (олк)', 'олк (отдел лабораторного контроля)']);
const explicitOlKHeadTitles = new Set(['начальник олк', 'руководитель олк', 'начальник отдела лабораторного контроля', 'руководитель отдела лабораторного контроля', 'начальник отдела лабораторного контроля (олк)', 'руководитель отдела лабораторного контроля (олк)']);
const genericOlKHeadTitles = new Set(['начальник отдела', 'руководитель отдела']);
// Previous card assignment, verified against AD rather than displayed as static text.
// Only a unique, active member of the central department can satisfy the fallback.
export const previousLabManagerEmail = 'k.golubin@avtodor-eng.ru';
export function summarizeLabDirectory(users: readonly LabDirectoryPerson[], configuredManagerEmail = ''): LabDirectorySummary {
  const members = new Map<string, LabDirectoryPerson>();
  for (const user of users) {
    if (user.accountDisabled) continue;
    const id = user.directoryObjectId?.trim().toLowerCase();
    // A missing stable identity would make a count unverifiable.
    if (!id) throw new Error('ULK_AD_MEMBER_GUID_MISSING');
    members.set(id, user);
  }
  const active = [...members.values()];
  const central = (user: LabDirectoryPerson) => centralDepartments.has(normalize(user.department)) || centralOlKDepartments.has(normalize(user.department));
  const byEmail = (email: string) => active.filter(user => user.fullName.trim() && central(user) && normalize(user.email) === normalize(email));
  const result = (heads: LabDirectoryPerson[]): LabDirectorySummary => ({ employeeCount: members.size, manager: heads.length === 1 ? { name: heads[0]!.fullName.trim().replace(/\s+/g, ' '), avatar: '' } : null });
  // Explicit configured assignment is optional; never silently fall back if invalid.
  if (configuredManagerEmail.trim()) return result(byEmail(configuredManagerEmail));
  const heads = active.filter(user => {
    const position = normalize(user.position);
    return user.fullName.trim() && (explicitHeadTitles.has(position)
      || (centralDepartments.has(normalize(user.department)) && genericHeadTitles.has(position)));
  });
  if (heads.length) return result(heads);
  const departmentHeads = active.filter(user => {
    const position = normalize(user.position);
    return user.fullName.trim() && centralOlKDepartments.has(normalize(user.department))
      && (explicitOlKHeadTitles.has(position) || genericOlKHeadTitles.has(position));
  });
  if (departmentHeads.length) return result(departmentHeads);
  return result(byEmail(previousLabManagerEmail));
}
