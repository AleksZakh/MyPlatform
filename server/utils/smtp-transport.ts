import nodemailer from 'nodemailer';
import { buildSpaceSmtpOptions, type SpaceSmtpConfig } from './smtp-options';

let warnedUnverified = false;

/** Create an isolated transport per send. Callers retain responsibility for closing it. */
export function createSpaceSmtpTransport(smtp: SpaceSmtpConfig, socketTimeout = 15_000) {
  const options = buildSpaceSmtpOptions(smtp, process.env.SPACE_SMTP_ALLOW_UNVERIFIED_TLS, socketTimeout);
  if (!options.tls.rejectUnauthorized && !warnedUnverified) {
    warnedUnverified = true;
    console.warn('[SMTP] Temporary unverified TLS enabled for the configured Exchange connector on port 2525.');
  }
  return nodemailer.createTransport(options);
}
