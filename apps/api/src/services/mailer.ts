import nodemailer from 'nodemailer';
import type { AuthConfig } from '../config/auth-env.js';

export interface RecoveryMailer {
  sendReset(email: string, url: string): Promise<void>;
}
export function createMailer(
  config: AuthConfig,
): (RecoveryMailer & { close(): void }) | undefined {
  const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_REQUIRE_TLS, MAIL_FROM } =
    config;
  if (
    !SMTP_HOST ||
    SMTP_PORT === undefined ||
    SMTP_SECURE === undefined ||
    SMTP_REQUIRE_TLS === undefined ||
    !MAIL_FROM
  )
    return undefined;
  const transport = nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_SECURE,
    requireTLS: SMTP_REQUIRE_TLS,
    ...(config.SMTP_USER
      ? { auth: { user: config.SMTP_USER, pass: config.SMTP_PASSWORD! } }
      : {}),
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
  return {
    async sendReset(email, url) {
      await transport.sendMail({
        from: MAIL_FROM,
        to: email,
        subject: 'Atur ulang kata sandi admin',
        text: `Permintaan pengaturan ulang kata sandi telah diterima.\n\nBuka tautan berikut dalam 30 menit:\n${url}\n\nJika Anda tidak meminta perubahan ini, abaikan email ini.`,
      });
    },

    close: () => transport.close(),
  };
}
