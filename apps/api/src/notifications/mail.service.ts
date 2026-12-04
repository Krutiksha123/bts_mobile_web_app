import { Injectable, Logger } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';

export interface MailAttachment { filename: string; content: Buffer; contentType: string }

/**
 * Email through any SMTP provider (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM).
 * With no SMTP_HOST, nothing is sent and callers record "email not configured".
 * MAIL_TRANSPORT=json keeps messages in memory (used by tests).
 */
@Injectable()
export class MailService {
  private readonly log = new Logger('Mail');
  private readonly transport: Transporter | null;
  readonly from = process.env.MAIL_FROM ?? 'BuildINT One <no-reply@buildint.local>';
  /** Messages captured when MAIL_TRANSPORT=json. */
  readonly outbox: { to: string; subject: string; attachments: string[] }[] = [];

  constructor() {
    if (process.env.MAIL_TRANSPORT === 'json') this.transport = nodemailer.createTransport({ jsonTransport: true });
    else if (process.env.SMTP_HOST) {
      this.transport = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT ?? 587),
        secure: Number(process.env.SMTP_PORT ?? 587) === 465,
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
      });
    } else this.transport = null;
  }

  get configured() {
    return !!this.transport;
  }

  /** Returns a short status for the record: "sent", "not configured" or "failed: …". */
  async send(to: string, subject: string, html: string, attachments: MailAttachment[] = []): Promise<string> {
    if (!this.transport) return 'not configured';
    try {
      await this.transport.sendMail({ from: this.from, to, subject, html, attachments });
      if (process.env.MAIL_TRANSPORT === 'json') this.outbox.push({ to, subject, attachments: attachments.map((a) => a.filename) });
      return 'sent';
    } catch (e) {
      this.log.warn(`Email to ${to} failed: ${(e as Error).message}`);
      return `failed: ${(e as Error).message}`.slice(0, 200);
    }
  }
}
