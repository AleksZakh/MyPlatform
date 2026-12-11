import { randomUUID } from 'node:crypto';
import type { H3Event } from 'h3';
import type { Prisma } from '@prisma/client';
import { writeAuditEvent } from '~~/server/utils/auditLog';
import { isStatisticsOwner } from '~~/server/services/usage-owner';
import { REVIEWED_DOCUMENTS_RESOURCE, REVIEWED_DOCUMENTS_USAGE_TARGET, REVIEWED_DOCUMENTS_AUDIT_RESOURCE } from '~~/shared/lab-reviewed-documents/catalog';

type Actor = { id: number; login?: string | null; email?: string | null; authType?: string | null };

/** Successful entry: audit and usage are durable together. No browser telemetry or queue required.
 * Existing statistics owner exclusion and global collection switch remain in force.
 * Future CRUD must use its own transaction and record business deltas, not call this VIEW helper. */
export async function writeReviewedOpen(event: H3Event, db: Prisma.TransactionClient, actor: Actor, journal = false) {
  await writeAuditEvent({ event, db, category: 'ACCESS', action: 'VIEW', result: 'SUCCESS',
    resourceKey: journal ? REVIEWED_DOCUMENTS_AUDIT_RESOURCE : REVIEWED_DOCUMENTS_RESOURCE, actorUserId: actor.id, actorLogin: actor.login,
    actorEmail: actor.email, actorAuthType: actor.authType, note: journal ? 'Просмотр журнала событий РРД' : 'Открытие реестра рассмотренной документации' });
  if (process.env.SPACE_STATISTICS_ENABLED !== '0' && !isStatisticsOwner(actor)) {
    await db.usageEvent.create({ data: { id: randomUUID(), actorId: actor.id, kind: 'PAGE',
      target: journal ? REVIEWED_DOCUMENTS_AUDIT_RESOURCE : REVIEWED_DOCUMENTS_USAGE_TARGET, source: 'SERVER' } });
  }
}
