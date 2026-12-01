import { z } from 'zod';
import { chatActor, input, openDialog, saveMessage } from '../../services/chat/service';
import { resolveShareTarget, accessibleChatAttachment } from '../../services/chat/share-target';
import { sendShareMail } from '../../services/chat/share-mail';
import { notifyDialog } from '../../services/chat/notify';
import { parseShareTarget, shareUrl, SHARE_LABELS } from '../../../shared/utils/chat-share';
const schema = z.object({ kind: z.string().max(40), id: z.string().max(36), recipientId: z.number().int().positive().max(2147483647), clientId: z.string().uuid(), comment: z.string().trim().max(1000).default(''), emailCopy: z.boolean().default(false) }).strict();
export default defineEventHandler(async event => {
  const actor = await chatActor(event), v = await input(event, schema, 'Проверьте получателя, ссылку и комментарий.');
  if (getHeader(event, 'sec-fetch-site') === 'cross-site') throw createError({ statusCode: 403 });
  const t = parseShareTarget(v.kind, v.id);
  if (!t) throw createError({ statusCode: 400, message: 'Объект не поддерживается.' });
  await resolveShareTarget(event, t); // sender must already have access
  if (t.kind === 'chat-attachment') await accessibleChatAttachment(t.id, v.recipientId); // No implicit grant to a different dialog.
  const url = shareUrl(t), body = ['Поделился: ' + SHARE_LABELS[t.kind], v.comment, url].filter(Boolean).join('\n');
  const { id } = await openDialog(actor.id, v.recipientId);
  const message = await saveMessage(actor.id, id, body, v.clientId);
  await notifyDialog(id);
  // A mail failure must not make the UI report a failed chat delivery.
  let emailStatus = 'NOT_REQUESTED';
  if (v.emailCopy) { try { emailStatus = await sendShareMail(message.id, actor.id, v.recipientId, body, url); } catch { emailStatus = 'UNKNOWN'; } }
  return { messageId: message.id, conversationId: id, emailStatus };
});
