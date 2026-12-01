import { createError, getHeader } from 'h3';
import { chatActor, conversationId, membership, saveMessage } from '../../../../services/chat/service';
import { receiveChatFile, removeUnreferencedChatFile } from '../../../../services/chat/attachment-storage';
import { notifyDialog } from '../../../../services/chat/notify';
import { prisma } from '../../../../utils/prisma';
import { CHAT_MAX_FILE_BYTES, CHAT_UUID, safeChatFilename, attachmentUrl, shareUrl } from '../../../../../shared/utils/chat-share';
import { sendShareMail } from '../../../../services/chat/share-mail';
const uploads = new Set<number>();
export default defineEventHandler(async event => {
  const actor = await chatActor(event), id = conversationId(event);
  if (getHeader(event, 'x-space-chat') !== '1' || getHeader(event, 'sec-fetch-site') === 'cross-site' || getHeader(event, 'content-type') !== 'application/octet-stream') throw createError({ statusCode: 403 });
  const clientId = (getHeader(event, 'x-file-key') || '').toLowerCase();
  let name: string; try { name = decodeURIComponent(getHeader(event, 'x-file-name') || ''); } catch { throw createError({ statusCode: 400 }); }
  const size = Number(getHeader(event, 'x-file-size'));
  if (!CHAT_UUID.test(clientId) || !safeChatFilename(name) || !Number.isSafeInteger(size) || size < 1 || size > CHAT_MAX_FILE_BYTES) throw createError({ statusCode: 400, message: 'Проверьте имя и размер файла (до 25 МБ).' });
  const len = getHeader(event, 'content-length');
  if (len !== undefined && Number(len) !== size) throw createError({ statusCode: 400, message: 'Размер файла не совпадает.' });
  await membership(actor.id, id);
  const conversation = await prisma.chatConversation.findUnique({ where: { id }, include: { members: { include: { user: { select: { status: true } } } } } });
  if (!conversation || conversation.archivedAt || !conversation.members.some(m => m.userId === actor.id && m.user.status === 'ACTIVE') || (conversation.kind === 'DIRECT' && (conversation.members.length !== 2 || conversation.members.some(m => m.user.status !== 'ACTIVE')))) throw createError({ statusCode: 403, message: 'Отправка в диалог недоступна.' });
  const body = 'Файл: ' + name + '\n' + attachmentUrl(clientId);
  const emailCopy = getHeader(event, 'x-file-email-copy') === '1';
  const recipientId = conversation.kind === 'DIRECT' ? conversation.members.find(m => m.userId !== actor.id)?.userId : undefined;
  if (emailCopy && !recipientId) throw createError({ statusCode: 400, message: 'Копия на почту доступна только в личной переписке.' });
  async function finish<T extends {id:number}>(message: T) {
    let emailStatus = 'NOT_REQUESTED';
    if (emailCopy && recipientId) { try { emailStatus = await sendShareMail(message.id, actor.id, recipientId, body, attachmentUrl(clientId), shareUrl({kind:'chat-attachment',id:clientId})); } catch { emailStatus = 'UNKNOWN'; } }
    return { ...message, emailStatus };
  }
  const prior = await prisma.chatMessage.findUnique({ where: { senderId_clientId: { senderId: actor.id, clientId } }, include: { attachment: true } });
  if (prior) {
    if (prior.conversationId !== id || prior.deletedAt || prior.body !== body || prior.attachment?.name !== name || prior.attachment?.size !== size) throw createError({ statusCode: 409, message: 'Ключ загрузки уже использован.' });
    // Discard retry payload rather than creating a second file.
    event.node.req.resume();
    const { attachment: _attachment, ...message } = prior;
    return finish(message);
  }
  const count = await prisma.chatAttachment.aggregate({ where: { message: { senderId: actor.id }, createdAt: { gt: new Date(Date.now() - 86_400_000) } }, _sum: { size: true } });
  if ((count._sum.size || 0) + size > 250 * 1024 * 1024) throw createError({ statusCode: 429, message: 'Достигнут суточный лимит вложений (250 МБ).' });
  if (uploads.has(actor.id) || uploads.size >= 8) throw createError({ statusCode: 429, message: 'Дождитесь завершения текущих загрузок.' });
  uploads.add(actor.id);
  try {
  const stored = await receiveChatFile(event, size);
  // Never delete bytes after an ambiguous database commit. The administrator can reconcile orphan files.
  let message;
  try { message = await saveMessage(actor.id, id, body, clientId, { id: clientId, name, ...stored }); }
  catch(e:any) {
    if ([400,403,404,409,429].includes(e?.statusCode) || e?.code==='P2002') await removeUnreferencedChatFile(stored.storageKey).catch(()=>{});
    throw e;
  }
  const actual = await prisma.chatAttachment.findUnique({ where: { id: clientId }, select: { storageKey: true } });
  if (actual && actual.storageKey !== stored.storageKey) await removeUnreferencedChatFile(stored.storageKey).catch(() => {});
  await notifyDialog(id);
  return await finish(message);
  } finally { uploads.delete(actor.id); }
});
