import { defineEventHandler, createError, getHeader, setHeader } from 'h3';
import { requirePermission } from '~~/server/services/access-control.service';
import { prisma } from '~~/server/utils/prisma';
import { writeReviewedOpen } from '~~/server/services/lab/reviewed-documents/audit';
import { REVIEWED_DOCUMENTS_RESOURCE, REVIEWED_DOCUMENTS_AUDIT_RESOURCE } from '~~/shared/lab-reviewed-documents/catalog';

export default defineEventHandler(async event => {
  setHeader(event, 'Cache-Control', 'private, no-store');
  if (event.context.externalSessionRevoked) throw createError({ statusCode: 401 });
  // Custom header prevents ordinary cross-origin form submissions; no client identity or action accepted.
  if (getHeader(event, 'x-space-rrd') !== '1') throw createError({ statusCode: 403 });
  await requirePermission(event, REVIEWED_DOCUMENTS_RESOURCE, 'VIEW');
  const permission = await requirePermission(event, REVIEWED_DOCUMENTS_AUDIT_RESOURCE, 'VIEW');
  // requirePermission resolves the authenticated, active database user.
  const actor = event.context.usageActor;
  if (!actor || actor.id !== permission.userId) throw createError({ statusCode: 401 });
  await prisma.$transaction(tx => writeReviewedOpen(event, tx, actor, true));
  return { allowed: true };
});
