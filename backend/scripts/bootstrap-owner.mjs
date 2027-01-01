import { createHmac, randomBytes } from 'node:crypto';
import 'dotenv/config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import nodemailer from 'nodemailer';
import { PrismaClient } from '../src/generated/prisma/client.js';

/**
 * Explicit single-use OWNER bootstrap script.
 * - Never executes automatically on server startup.
 * - Never exposes an HTTP endpoint.
 * - Never hardcodes or resets an existing owner's password.
 * - Creates a pending OWNER account and emails an expiring single-use activation link.
 */
const ownerEmailRaw = process.env.OWNER_BOOTSTRAP_EMAIL;
const databaseUrl = process.env.DATABASE_URL;
const otpSecret = process.env.OTP_HMAC_SECRET;
const frontendUrl = (process.env.FRONTEND_URL || 'https://ecommerce.bitsparkglobal.com').replace(
  /\/+$/,
  '',
);

if (!ownerEmailRaw || !databaseUrl || !otpSecret) {
  console.error(
    'ERROR: OWNER_BOOTSTRAP_EMAIL, DATABASE_URL, and OTP_HMAC_SECRET are required.',
  );
  process.exit(1);
}

const ownerEmail = ownerEmailRaw.trim();
const normalizedEmail = ownerEmail.toLowerCase();

const parsed = new URL(databaseUrl);
const adapter = new PrismaMariaDb({
  host: parsed.hostname,
  port: parsed.port ? Number(parsed.port) : 3306,
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: decodeURIComponent(parsed.pathname.replace(/^\/+/, '')),
  connectionLimit: 2,
});

const prisma = new PrismaClient({ adapter });

try {
  await prisma.$connect();

  const existingOwner = await prisma.user.findFirst({
    where: {
      roles: { some: { role: { code: 'OWNER' } } },
    },
    select: { id: true, normalizedEmail: true, accountStatus: true },
  });

  if (existingOwner) {
    console.log(
      JSON.stringify({
        event: 'owner_bootstrap_skipped',
        reason: 'Owner account already exists',
        accountStatus: existingOwner.accountStatus,
      }),
    );
    process.exit(0);
  }

  const ownerRole = await prisma.role.upsert({
    where: { code: 'OWNER' },
    create: {
      code: 'OWNER',
      name: 'Business Owner',
      description: 'Full authorized business and security management access.',
    },
    update: {},
  });

  const user = await prisma.user.upsert({
    where: { normalizedEmail },
    create: {
      email: ownerEmail,
      normalizedEmail,
      accountStatus: 'PENDING_SETUP',
      profile: { create: { displayName: 'Business Owner' } },
      roles: { create: { roleId: ownerRole.id } },
    },
    update: {},
  });

  const rawToken = randomBytes(32).toString('base64url');
  const secretHash = createHmac('sha256', otpSecret)
    .update(`OWNER_ACTIVATION:${rawToken}`, 'utf8')
    .digest('hex');

  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
  await prisma.authChallenge.create({
    data: {
      userId: user.id,
      email: normalizedEmail,
      purpose: 'OWNER_ACTIVATION',
      secretHash,
      maxAttempts: 5,
      expiresAt,
    },
  });

  const activationUrl = `${frontendUrl}/auth/setup?token=${encodeURIComponent(rawToken)}&mode=owner`;

  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD) {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 465),
      secure: (process.env.SMTP_SECURE || 'true') === 'true',
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
    });
    await transporter.sendMail({
      from: `"${process.env.MAIL_FROM_NAME || 'Bitspark Global'}" <${process.env.MAIL_FROM_ADDRESS || process.env.SMTP_USER}>`,
      to: ownerEmail,
      subject: 'Activate your Bitspark Global Owner account',
      text: `Use this single-use link (expires in 60 minutes) to activate your Owner account:\n\n${activationUrl}`,
    });
    console.log(JSON.stringify({ event: 'owner_activation_email_sent', expiresAt }));
  } else {
    console.log(
      JSON.stringify({
        event: 'owner_activation_created_smtp_missing',
        note: 'Configure SMTP_* env vars to deliver activation email automatically.',
        expiresAt,
      }),
    );
  }
} finally {
  await prisma.$disconnect();
}
