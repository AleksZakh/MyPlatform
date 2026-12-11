import { OINTO_PATH, OINTO_RESOURCE } from '../ointo';
import { REVIEWED_DOCUMENTS_RESOURCE } from '../lab-reviewed-documents/catalog';

export type PageAccess = { resources: string[]; fallbackResources?: string[]; action?: 'VIEW' | 'UPDATE' } | { upts: true };
export const labPageResources = ['lab.sampling-tests', 'lab.plps', 'lab.materials', 'lab.manufacturers', 'lab.test-objects', 'lab.event-journal'];
/** These keys mirror server permissions. Multiple resources mean any VIEW grant. */
export function pageAccess(path: string, query: Record<string, unknown> = {}): PageAccess | null {
  path = path.replace(/\/+$/, '') || '/';
  if (path === OINTO_PATH || path.startsWith(`${OINTO_PATH}/`)) return { resources: [OINTO_RESOURCE] };
  if (path === '/departments/upts' || path.startsWith('/departments/upts/')) return { upts: true };
  if (path === '/departments/diagnostic') return { resources: [query.module === 'works' ? 'diagnostic.works' : query.module === 'structures' ? 'diagnostic.structures' : 'diagnostic.contracts'] };
  if (path === '/departments/lab') return { resources: labPageResources, fallbackResources: [REVIEWED_DOCUMENTS_RESOURCE] };
  const keys: Record<string, string> = {
    '/departments/lab/sampling': 'lab.sampling-tests', '/departments/lab/testprotocol': 'lab.test-protocols',
    '/admin/users': 'admin.users', '/admin/audit-log': 'system.audit-log', '/admin/statistics': 'system.usage-statistics',
  };
  if (keys[path]) return { resources: [keys[path]] };
  if (path === '/library/video-settings') return { resources: ['library.manage'], action: 'UPDATE' };
  return null;
}

/** New resources are checked only after all legacy checks deny access. This avoids
 * blocking an existing laboratory viewer if the new resource is not migrated yet.
 * Errors in the original checks retain the original fail-closed behavior. */
export async function hasPageResourceAccess(
  rule: Extract<PageAccess, { resources: string[] }>,
  check: (resource: string) => Promise<{ allowed: boolean }>,
): Promise<boolean> {
  const checks = await Promise.all(rule.resources.map(check));
  if (checks.some(result => result.allowed)) return true;
  if (!rule.fallbackResources?.length) return false;
  const fallback = await Promise.all(rule.fallbackResources.map(check));
  return fallback.some(result => result.allowed);
}
