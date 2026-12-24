import { OINTO_PATH } from '../ointo';

/** Pages whose own workspace owns vertical scrolling, inside the common shell. */
export function usesContainedPage(path: string): boolean {
  const normalized = path.replace(/\/+$/, '') || '/';
  return [
    OINTO_PATH, '/departments/diagnostic', '/departments/lab', '/admin/audit-log',
    '/admin/data', '/admin/statistics', '/profile', '/surveys', '/admin/access', '/admin/users', '/ad/browser',
  ].includes(normalized) || normalized.startsWith('/admin/users/');
}
