import type { Prisma } from '@prisma/client';
import { RRD_ADMIN_ACTIONS } from '../../../../shared/lab-reviewed-documents/temporary-access';
import { isSystemAdminLogin } from '../../../../shared/utils/access-decision';
import { accessError } from '../../access-input';
import type { AccessSnapshot } from '../../../../shared/types/access-management';

/** A directly assigned active domain administrator is an independent recovery anchor.
 * Group/department/temporary grants and global sysadmins are not counted as anchors. */
export async function directRrdAdmins(db: Prisma.TransactionClient, adminLogins: unknown): Promise<number[]> {
  const users = await db.user.findMany({
    where: { authType: 'DOMAIN', status: 'ACTIVE', deletedAt: null, directoryObjectId: { not: null },
      AND: RRD_ADMIN_ACTIONS.map(([key,action]): Prisma.UserWhereInput => ({
        permissions: { some: { resource: { key, isActive: true }, action } },
        permissionDenials: { none: { resource: { key }, action: { in: action === 'VIEW' ? ['VIEW'] : ['VIEW',action] } } },
      })),
    }, select: { id: true, login: true },
  });
  return users.filter(user => !!user.login && !isSystemAdminLogin(user.login,adminLogins)).map(user => user.id);
}
export function fullPermanentRrd(snapshot: AccessSnapshot): boolean {
  return snapshot.subject.isActive && !snapshot.subject.isSystemAdmin && RRD_ADMIN_ACTIONS.every(([key,action]) =>
    snapshot.data.some(row => row.key===key && row.isActive && row.actions[action].effectiveGranted));
}
export function requireRrdRecoveryAnchor(before: readonly number[], after: readonly number[], groupRevoke: boolean, lostEffectiveAdmin: boolean) {
  if (after.length === 0 && (before.length > 0 || groupRevoke || lostEffectiveAdmin))
    accessError(409, 'RRD_LAST_PERMANENT_ADMIN', 'Нельзя убрать последний гарантированный полный доступ к РРД. Сначала назначьте другому активному доменному сотруднику все 8 прав РРД напрямую и проверьте его доступ.');
}
