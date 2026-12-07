import { withSpaceMail } from './space-mail';
// SPACE_MAIL_V1
import { createSpaceSmtpTransport } from './smtp-transport';

/** Send a delivery test through the same SMTP configuration as other Space mail. */
export async function sendProfileTestMail(to: string): Promise<void> {
  const { smtp } = useRuntimeConfig();
  if (!smtp.host || !smtp.from) {
    throw new Error('SMTP_NOT_CONFIGURED');
  }

  const transport = createSpaceSmtpTransport(smtp);

  try {
    const info = await transport.sendMail(withSpaceMail({
      from: String(smtp.from),
      to,
      subject: 'Space — тестовое уведомление',
      text: [
        'Здравствуйте!',
        '',
        'Это тестовое письмо из личного кабинета Space.',
        'Если вы получили его, почтовый сервер успешно доставил уведомление.',
        '',
        'Никаких действий предпринимать не нужно.',
        'Корпоративный портал Space',
      ].join('\n'),
    }, { category: 'Личный кабинет · Проверка почты', siteUrl: String(useRuntimeConfig().siteUrl || ''), action: {url:'/profile',label:'Открыть личный кабинет'}, footerNote:'Это тестовое письмо, которое вы запросили в Space.' }));
    if (!info.accepted?.length) throw new Error('SMTP_RECIPIENT_REJECTED');
  } finally {
    transport.close();
  }
}
