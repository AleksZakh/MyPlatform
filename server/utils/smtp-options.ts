/** Server-only SMTP policy. Never weaken TLS for other connections. */
export interface SpaceSmtpConfig {
  host?: unknown;
  port?: unknown;
  secure?: unknown;
  user?: unknown;
  password?: unknown;
  from?: unknown;
}

export function buildSpaceSmtpOptions(
  smtp: SpaceSmtpConfig,
  allowUnverifiedTls?: string,
  socketTimeout = 15_000,
) {
  const host = String(smtp.host ?? '').trim();
  const port = smtp.port == null || smtp.port === '' ? 587 : Number(smtp.port);
  const mode = String(smtp.secure ?? false).trim().toLowerCase();
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP_HOST_OR_PORT_INVALID');
  }
  if (mode !== 'true' && mode !== 'false') {
    throw new Error('SMTP_SECURE_INVALID');
  }
  const secure = mode === 'true';
  const user = String(smtp.user ?? '');
  const pass = String(smtp.password ?? '');
  if (Boolean(user) !== Boolean(pass)) {
    throw new Error('SMTP_CREDENTIALS_INCOMPLETE');
  }

  // This is the connector explicitly approved for the temporary exception.
  // A change of hostname, port, or TLS mode restores strict verification.
  const exchange2525 =
    host.toLowerCase() === 'msk-engmail02.corp.avtodor-eng.ru' &&
    port === 2525 && !secure;
  const unverified = allowUnverifiedTls === 'true' && exchange2525;

  return {
    host,
    port,
    secure,
    requireTLS: !secure,
    ignoreTLS: false,
    opportunisticTLS: false,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout,
    ...(user && pass ? {
      auth: { user, pass },
      ...(exchange2525 ? { authMethod: 'LOGIN' } : {}),
    } : {}),
    tls: {
      minVersion: 'TLSv1.2' as const,
      rejectUnauthorized: !unverified,
    },
  };
}
