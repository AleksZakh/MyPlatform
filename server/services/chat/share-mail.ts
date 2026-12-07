import { withSpaceMail } from '../../utils/space-mail';
// SPACE_MAIL_V1
import { createSpaceSmtpTransport } from '../../utils/smtp-transport';
import { prisma } from '../../utils/prisma';
// A separate receipt prevents duplicate sends on a retry and never rolls back the chat message.
export async function sendShareMail(messageId: number, senderId: number, recipientId: number, body: string, relativeUrl: string, emailUrl = relativeUrl) {
  const reservation = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261201, ${senderId}::int)`;
    const old = await tx.chatShareMail.findUnique({ where: { messageId } });
    if (old) return { send: false, status: old.status };
    const count = await tx.chatShareMail.count({ where: { message: { senderId }, createdAt: { gt: new Date(Date.now() - 60_000) } } });
    if (count >= 5) return { send: false, status: 'LIMIT' };
    await tx.chatShareMail.create({ data: { messageId } });
    return { send: true, status: 'PENDING' };
  });
  if (!reservation.send) return reservation.status === 'PENDING' ? 'UNKNOWN' : reservation.status;
  let status = 'FAILED';
  try {
    const recipient = await prisma.user.findFirst({ where: { id: recipientId, status: 'ACTIVE' }, select: { email: true } });
    const email = recipient?.email?.trim();
    const config = useRuntimeConfig();
    const smtp = config.smtp;
    const base = new URL(String(config.siteUrl));
    if (base.protocol !== 'https:' || base.username || base.password || !email || !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email) || !smtp.host || !smtp.from) throw new Error('SMTP, HTTPS siteUrl or recipient email not configured');
    const transport = createSpaceSmtpTransport(smtp);
    // SMTP accept is not proof of final delivery. Do not attach a copy of a restricted file.
    status = 'UNKNOWN';
    try { const result = await transport.sendMail(withSpaceMail({ from: String(smtp.from), to: email, subject: 'Space — вам отправили ссылку', text: body.slice(0, -relativeUrl.length) + new URL(emailUrl, base.origin).href + '\n\nДля открытия необходимы учётная запись Space и права на объект.' }, { category:'Мессенджер · Общая ссылка', siteUrl:base.href, action:{url:new URL(emailUrl,base.origin).href,label:'Открыть объект в Space'}, footerNote:'Копия сообщения отправлена по запросу пользователя Space. Для просмотра объекта необходимы права доступа.' }));
    status = result.accepted.length ? 'SENT' : 'FAILED';
    } finally { transport.close(); }
  } catch (e: any) {
    // Avoid logging recipient, text, credentials, or paths from SMTP errors.
    console.warn('[CHAT SHARE] Email copy failed:', String(e?.code || e?.name || 'SMTP_ERROR'), Number(e?.responseCode) || '');
    if (status === 'UNKNOWN' && (e?.responseCode || ['EAUTH','ECONNECTION','ECONNREFUSED','EENVELOPE'].includes(e?.code))) status = 'FAILED';
  }
  await prisma.chatShareMail.update({ where: { messageId }, data: { status, finishedAt: new Date() } });
  return status;
}
