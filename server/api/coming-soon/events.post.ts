import { createError, defineEventHandler, setHeader } from 'h3';
import { getAccessActor, requirePermission } from '../../services/access-control.service';
import { workBody } from '../../services/work/access';
import { writeAuditEvent } from '../../utils/auditLog';
import { buildComingSoonAudit } from '../../services/coming-soon-audit.mjs';
import { pageAccess } from '../../../shared/utils/page-access';

export default defineEventHandler(async event => {
  setHeader(event, 'Cache-Control', 'private, no-store');
  if (event.context.externalSessionRevoked) throw createError({ statusCode: 401 });
  const { user } = await getAccessActor(event);
  // Same JSON-only/custom-header protection and request size limit as Space's statistics API.
  const entry = buildComingSoonAudit(await workBody(event));
  if (!entry) throw createError({ statusCode: 400, message: 'Недопустимое событие заглушки.' });

  // Respect the existing page resource policy; a denied page must not appear as visited.
  const rule = pageAccess(entry.path);
  if (rule) {
    if ('upts' in rule) throw createError({ statusCode: 403 });
    let allowed = false;
    for (const resource of rule.resources) {
      try {
        await requirePermission(event, resource, rule.action || 'VIEW', { auditDenial: false });
        allowed = true;
        break;
      } catch (error: unknown) {
        if ((error as { statusCode?: number })?.statusCode !== 403) throw error;
      }
    }
    if (!allowed) throw createError({ statusCode: 403 });
  }

  // Server identity, timestamp and request metadata; never trust the submitted user.
  await writeAuditEvent({
    event, ...entry.audit,
    actorUserId: user.id, actorLogin: user.login, actorEmail: user.email,
    actorAuthType: user.authType,
  });
  return { ok: true };
});
