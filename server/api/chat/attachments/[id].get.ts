import {sendFilePreview} from '../../../services/file-preview';
import { createError, getRouterParam, sendStream, setHeader } from 'h3';
import { chatActor } from '../../../services/chat/service';
import { openChatFile } from '../../../services/chat/attachment-storage';
import { prisma } from '../../../utils/prisma';
import { CHAT_UUID, contentDisposition } from '../../../../shared/utils/chat-share';
export default defineEventHandler(async event => {
  const actor = await chatActor(event), id = getRouterParam(event, 'id') || '';
  if (!CHAT_UUID.test(id)) throw createError({ statusCode: 404 });
  const f = await prisma.chatAttachment.findFirst({ where: { id, message: { deletedAt: null, conversation: { members: { some: { userId: actor.id, user: { status: 'ACTIVE' } } } } } }, include: { message: { select: { body: true } } } });
  if (!f || !f.message.body.split('\n').includes('/api/chat/attachments/' + f.id)) throw createError({ statusCode: 404, message: 'Файл не найден или недоступен.' });
  let handle; try { handle = await openChatFile(f.storageKey, f.size); } catch { throw createError({ statusCode: 404, message: 'Файл отсутствует в хранилище.' }); }
  if(getQuery(event).preview==='1')return sendFilePreview(event,handle,f.name,f.size);
  setHeader(event, 'Content-Type', 'application/octet-stream');
  setHeader(event, 'Content-Disposition', contentDisposition(f.name));
  setHeader(event, 'Cache-Control', 'private, no-store');
  setHeader(event, 'X-Content-Type-Options', 'nosniff');
  setHeader(event, 'Content-Security-Policy', "sandbox; default-src 'none'");
  setHeader(event, 'Content-Length', f.size);
  return sendStream(event, handle.createReadStream());
});
