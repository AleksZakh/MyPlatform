import { defineEventHandler, getQuery, createError, setHeader } from 'h3';
import { prisma } from '~~/server/utils/prisma';
import { requirePermission } from '~~/server/services/access-control.service';
import { auditModules } from '~~/server/services/audit-modules';
import { REVIEWED_DOCUMENTS_RESOURCE, REVIEWED_DOCUMENTS_AUDIT_RESOURCE } from '~~/shared/lab-reviewed-documents/catalog';

export default defineEventHandler(async event => {
  setHeader(event, 'Cache-Control', 'private, no-store');
  if (event.context.externalSessionRevoked) throw createError({ statusCode: 401 });
  await requirePermission(event, REVIEWED_DOCUMENTS_RESOURCE, 'VIEW');
  await requirePermission(event, REVIEWED_DOCUMENTS_AUDIT_RESOURCE, 'VIEW');
  const q = getQuery(event);
  const page = q.page === undefined ? 1 : Number(q.page);
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) throw createError({ statusCode: 400 });
  const where = auditModules.rrd!;
  const [rows, total] = await prisma.$transaction([
    prisma.auditLog.findMany({ where, orderBy: [{timestamp:'desc'}, {id:'desc'}], skip:(page-1)*50, take:50,
      select:{id:true,timestamp:true,actorUserId:true,actorLogin:true,actorEmail:true,action:true,result:true,resourceKey:true,entityType:true,entityId:true,note:true,changes:true,afterData:true,beforeData:true} }),
    prisma.auditLog.count({ where }),
  ]);
  const ids = [...new Set(rows.flatMap(r=>r.actorUserId ? [r.actorUserId] : []))];
  const users = await prisma.user.findMany({where:{id:{in:ids}},select:{id:true,fullName:true}});
  const names = new Map(users.map(u=>[u.id,u.fullName]));
  return { rows:rows.map(r=>({...r,actorName:(r.actorUserId ? names.get(r.actorUserId) : null) || r.actorLogin || r.actorEmail})), total, page };
});
