import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { type Transporter } from 'nodemailer';
import { decryptString, encryptString } from '../../common/utils/crypto.util';
import { redactString } from '../../common/utils/redact.util';
import type { AppEnv } from '../../config/env.schema';
import { PrismaService } from '../../database/prisma.service';
import {
  type EmailTemplateData,
  type EmailTemplateKey,
  renderEmailTemplate,
} from './mail.templates';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter | null = null;
  private readonly encryptionKey: string;
  private readonly fromAddress: string;
  private readonly fromName: string;
  private readonly replyTo: string | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<AppEnv, true>,
  ) {
    this.encryptionKey =
      this.config.get('AUTH_ENCRYPTION_KEY', { infer: true }) ??
      'dev-only-insecure-encryption-key-change-me';
    this.fromName = this.config.get('MAIL_FROM_NAME', { infer: true });
    this.fromAddress =
      this.config.get('MAIL_FROM_ADDRESS', { infer: true }) ?? 'no-reply@bitsparkglobal.com';
    this.replyTo = this.config.get('MAIL_REPLY_TO', { infer: true });

    const host = this.config.get('SMTP_HOST', { infer: true });
    const user = this.config.get('SMTP_USER', { infer: true });
    const pass = this.config.get('SMTP_PASSWORD', { infer: true });

    if (host && user && pass) {
      this.transporter = nodemailer.createTransport({
        host,
        port: this.config.get('SMTP_PORT', { infer: true }),
        secure: this.config.get('SMTP_SECURE', { infer: true }),
        auth: { user, pass },
        tls: { rejectUnauthorized: true },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
      });
    }
  }

  isSmtpConfigured(): boolean {
    return this.transporter !== null;
  }

  async queueEmail(params: {
    idempotencyKey: string;
    recipientEmail: string;
    templateKey: EmailTemplateKey;
    data: EmailTemplateData;
    expiresAt?: Date;
  }): Promise<string> {
    const rendered = renderEmailTemplate(params.templateKey, {
      ...params.data,
      supportEmail: this.replyTo ?? 'support@bitsparkglobal.com',
    });

    const payloadEncrypted = encryptString(JSON.stringify(params.data), this.encryptionKey);

    const record = await this.prisma.emailOutbox.upsert({
      where: { idempotencyKey: params.idempotencyKey },
      create: {
        idempotencyKey: params.idempotencyKey,
        recipientEmail: params.recipientEmail,
        templateKey: params.templateKey,
        subject: rendered.subject,
        payloadEncrypted,
        expiresAt: params.expiresAt,
      },
      update: {},
    });

    // Attempt timely delivery after DB commit without blocking the HTTP response.
    void this.deliverById(record.id).catch(() => undefined);

    return record.id;
  }

  async deliverById(id: string): Promise<boolean> {
    const now = new Date();
    const lockCutoff = new Date(now.getTime() - 2 * 60 * 1000);

    const claimed = await this.prisma.emailOutbox.updateMany({
      where: {
        id,
        status: { in: ['PENDING', 'FAILED'] },
        attempts: { lt: 5 },
        nextAttemptAt: { lte: now },
        OR: [{ lockedAt: null }, { lockedAt: { lt: lockCutoff } }],
      },
      data: {
        status: 'PROCESSING',
        lockedAt: now,
        attempts: { increment: 1 },
      },
    });

    if (claimed.count === 0) {
      return false;
    }

    const row = await this.prisma.emailOutbox.findUnique({ where: { id } });
    if (!row) {
      return false;
    }

    if (row.expiresAt && row.expiresAt <= now) {
      await this.prisma.emailOutbox.update({
        where: { id },
        data: { status: 'FAILED', lockedAt: null, lastError: 'Payload expired before delivery' },
      });
      return false;
    }

    if (!this.transporter) {
      await this.prisma.emailOutbox.update({
        where: { id },
        data: {
          status: 'PENDING',
          lockedAt: null,
          nextAttemptAt: new Date(now.getTime() + 10 * 60 * 1000),
          lastError: 'SMTP credentials not configured',
        },
      });
      this.logger.warn(
        JSON.stringify({
          event: 'email_delivery_deferred',
          templateKey: row.templateKey,
          reason: 'SMTP credentials not configured',
        }),
      );
      return false;
    }

    try {
      const data = JSON.parse(
        decryptString(row.payloadEncrypted, this.encryptionKey),
      ) as EmailTemplateData;
      const rendered = renderEmailTemplate(row.templateKey as EmailTemplateKey, {
        ...data,
        supportEmail: this.replyTo ?? 'support@bitsparkglobal.com',
      });

      await this.transporter.sendMail({
        from: `"${this.fromName}" <${this.fromAddress}>`,
        to: row.recipientEmail,
        replyTo: this.replyTo,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      });

      await this.prisma.emailOutbox.update({
        where: { id },
        data: { status: 'SENT', sentAt: new Date(), lockedAt: null, lastError: null },
      });
      return true;
    } catch (error) {
      const message = redactString(error instanceof Error ? error.message : 'SMTP delivery error');
      const backoffMs = Math.min(60 * 60 * 1000, 60_000 * 2 ** Math.max(0, row.attempts - 1));
      await this.prisma.emailOutbox.update({
        where: { id },
        data: {
          status: row.attempts >= row.maxAttempts ? 'FAILED' : 'PENDING',
          lockedAt: null,
          nextAttemptAt: new Date(Date.now() + backoffMs),
          lastError: message.slice(0, 500),
        },
      });
      this.logger.warn(
        JSON.stringify({
          event: 'email_delivery_failed',
          templateKey: row.templateKey,
          attempts: row.attempts,
          error: message.slice(0, 200),
        }),
      );
      return false;
    }
  }

  async processPendingOutbox(limit = 20): Promise<{ processed: number; sent: number }> {
    const now = new Date();
    const pending = await this.prisma.emailOutbox.findMany({
      where: {
        status: 'PENDING',
        nextAttemptAt: { lte: now },
        attempts: { lt: 5 },
      },
      orderBy: { nextAttemptAt: 'asc' },
      take: limit,
      select: { id: true },
    });

    let sent = 0;
    for (const item of pending) {
      if (await this.deliverById(item.id)) {
        sent += 1;
      }
    }
    return { processed: pending.length, sent };
  }
}
