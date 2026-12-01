import nodemailer from 'nodemailer';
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
    const secure = String(smtp.secure).toLowerCase() === 'true';
    const user = String(smtp.user || ''), pass = String(smtp.password || '');
    if (!!user !== !!pass) throw new Error('SMTP credentials incomplete');
    const transport = nodemailer.createTransport({ host: String(smtp.host), port: Number(smtp.port || 587), secure, requireTLS: !secure, ...(user && pass ? { auth: { user, pass } } : {}), connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000, tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true } });
    // SMTP accept is not proof of final delivery. Do not attach a copy of a restricted file.
    status = 'UNKNOWN';
    try { const result = await transport.sendMail({ from: String(smtp.from), to: email, subject: 'Space — вам отправили ссылку', text: body.slice(0, -relativeUrl.length) + new URL(emailUrl, base.origin).href + '\n\nДля открытия необходимы учётная запись Space и права на объект.' });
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
