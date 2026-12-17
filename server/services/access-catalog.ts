import { ACCESS_ACTIONS, type AccessActionName } from '../../shared/types/access-management'

import { OINTO_RESOURCE } from '../../shared/ointo';
import { REVIEWED_DOCUMENTS_RESOURCE, REVIEWED_DOCUMENTS_AUDIT_RESOURCE, REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE } from '../../shared/lab-reviewed-documents/catalog';

/** Explicit operations for non-table resources. Extend here when adding a feature. */
const featureActions: Readonly<Record<string, readonly AccessActionName[]>> = {
  [OINTO_RESOURCE]: ['VIEW'],
  'ointo.access-admin': ['VIEW', 'UPDATE'],
  'ointo.dictionaries': ['VIEW', 'CREATE', 'UPDATE'],
  'ointo.registry': ['VIEW', 'CREATE', 'UPDATE'],
  'upts.access-admin': ['VIEW', 'UPDATE'],
  'upts.event-journal': ['VIEW'],
  'upts.trash': ['VIEW'],
  'lab.access-admin': ['VIEW', 'UPDATE'],
  'diagnostic.access-admin': ['VIEW', 'UPDATE'],
  'diagnostic.contracts.trash': ['VIEW'],
  'library.manage': ['VIEW', 'UPDATE'],
  'projects.shared': ['VIEW', 'CREATE', 'UPDATE'],
  'admin.center': ['VIEW'],
  'admin.users': ['VIEW'],
  'admin.users.lifecycle': ['VIEW', 'UPDATE', 'DELETE'],
  'system.audit-log': ['VIEW'],
  'system.usage-statistics': [], // Personal statistics cannot be delegated.
  'admin.department-mapping': [],
  'admin.ad-cache-refresh': ['UPDATE'],
  // Reserved until scoped delegation is implemented; legacy grants can be revoked.
  'admin.department-permissions': [],
  'lab.event-journal': ['VIEW'],
  [REVIEWED_DOCUMENTS_AUDIT_RESOURCE]: ['VIEW'], // Explicit grant; never inherit the laboratory observer role.
  [REVIEWED_DOCUMENTS_DICTIONARIES_RESOURCE]: ['VIEW', 'CREATE', 'UPDATE'],
  [REVIEWED_DOCUMENTS_RESOURCE]: ['VIEW', 'CREATE', 'UPDATE', 'DELETE'], // Explicit grants only; DELETE archives.
  'lab.incoming-control.edit-lock-override': ['UPDATE'],
}

/** Membership changes can indirectly grant permissions; keep them admin-only in v1. */
export function isSystemAdminOperation(key: string): boolean {
  return key === 'admin.department-permissions' || key === 'admin.department-mapping'
}

export function assignableActions(resource: { key: string; type: string }): readonly AccessActionName[] {
  return featureActions[resource.key] ?? (resource.type === 'TABLE' ? ACCESS_ACTIONS : [])
}
