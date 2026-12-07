import { withSpaceMail } from './space-mail';
// SPACE_MAIL_V1
import { createSpaceSmtpTransport } from './smtp-transport';

type SendVerificationEmailParams = {
  email: string;
  fullName: string;
  token: string;
};

type SendActivationEmailParams = {
  email: string;
  fullName: string;
  token: string;
};

export const sendActivationEmail = async ({
  email,
  fullName,
  token,
}: SendActivationEmailParams) => {
  const config = useRuntimeConfig();

  const host = String(config.smtp.host || '');

  const from = String(config.smtp.from || '');

  const siteUrl = String(
    config.siteUrl || '',
  ).replace(/\/$/, '');

  if (!host) {
    throw new Error(
      'SMTP host is not configured',
    );
  }

  if (!from) {
    throw new Error(
      'SMTP sender address is not configured',
    );
  }

  if (!siteUrl) {
    throw new Error(
      'Application site URL is not configured',
    );
  }

  const transporter = createSpaceSmtpTransport(config.smtp);

  const activationUrl =
    `${siteUrl}/activate-account?token=${encodeURIComponent(token)}`;

  try {
    await transporter.sendMail(withSpaceMail({
      from,
      to: email,

      subject:
        'Space — активация учётной записи',

      text: [
        `Здравствуйте, ${fullName}!`,
        '',
        'Ваша заявка на доступ к Space одобрена.',
        '',
        'Для активации учётной записи и установки пароля перейдите по ссылке:',
        activationUrl,
        '',
        'Ссылка действует 24 часа.',
        '',
        `Ваш логин: ${email}`,
        '',
        'Если вы не подавали заявку на доступ, обратитесь к администратору.',
      ].join('\n'),
    }, { category:'Безопасность · Активация аккаунта', siteUrl, action:{url:activationUrl,label:'Активировать учётную запись'}, footerNote:'Не пересылайте это письмо. Ссылка предназначена только для получателя.' }));
  } finally {
    transporter.close();
  }
};

export const sendVerificationEmail = async ({
  email,
  fullName,
  token,
}: SendVerificationEmailParams) => {
  const config = useRuntimeConfig();
  // console.log('[sendVerificationEmail] config:', config)

  const host = String(config.smtp.host || '');

  const from = String(config.smtp.from || '');

  const appBaseUrl = String(
    config.siteUrl || '',
  ).replace(/\/$/, '');

  // console.log('[sendVerificationEmail] config:', appBaseUrl)
  if (!host) {
    throw new Error(
      'SMTP host is not configured',
    );
  }

  if (!from) {
    throw new Error(
      'SMTP sender address is not configured',
    );
  }

  if (!appBaseUrl) {
    throw new Error(
      'Application base URL is not configured',
    );
  }

  const transporter = createSpaceSmtpTransport(config.smtp);

  const verificationUrl =
    `${appBaseUrl}/verify-email?token=${encodeURIComponent(token)}`;

  try {
    await transporter.sendMail(withSpaceMail({
      from,
      to: email,

      subject:
        'Space — подтверждение электронной почты',

      text: [
        `Здравствуйте, ${fullName}!`,
        '',
        'Вы отправили заявку на регистрацию в Space.',
        '',
        'Для подтверждения электронной почты перейдите по ссылке:',
        verificationUrl,
        '',
        'Ссылка действует 24 часа.',
        '',
        'Если вы не отправляли заявку, просто проигнорируйте это письмо.',
      ].join('\n'),
    }, { category:'Безопасность · Подтверждение почты', siteUrl:appBaseUrl, action:{url:verificationUrl,label:'Подтвердить email'}, footerNote:'Не пересылайте это письмо. Ссылка предназначена только для получателя.' }));
  } finally {
    transporter.close();
  }
};
