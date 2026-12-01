import { chatActor } from '../../services/chat/service';
import { prisma } from '../../utils/prisma';
export default defineEventHandler(async event => {
  const actor = await chatActor(event), q = getQuery(event);
  const search = typeof q.q === 'string' ? q.q.trim().slice(0, 120) : '';
  const rows = await prisma.user.findMany({ where: { id: { not: actor.id }, status: 'ACTIVE', deletedAt: null, ...(search ? { OR: [{ fullName: { contains: search, mode: 'insensitive' } }, { login: { contains: search, mode: 'insensitive' } }, { email: { contains: search, mode: 'insensitive' } }] } : {}) }, select: { id: true, fullName: true, login: true, email: true, department: { select: { name: true } } }, orderBy: [{ fullName: 'asc' }, { id: 'asc' }], take: 31 });
  return { people: rows.slice(0, 30).map(u => ({ id: u.id, name: u.fullName || u.login || `Сотрудник #${u.id}`, department: u.department?.name || '', hasEmail: !!u.email })), more: rows.length > 30 };
});
