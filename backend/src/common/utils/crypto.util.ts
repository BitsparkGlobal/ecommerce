import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import * as argon2 from 'argon2';

const COMMON_WEAK_PASSWORDS = new Set([
  'password1234567',
  'password12345678',
  '123456789012345',
  'qwerty123456789',
  'letmein12345678',
  'welcome12345678',
  'bitsparkglobal1',
  'bitspark1234567',
  'administrator12',
]);

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export interface PasswordValidationResult {
  valid: boolean;
  reason?: string;
}

export function validatePasswordPolicy(password: string, email?: string): PasswordValidationResult {
  if (typeof password !== 'string') {
    return { valid: false, reason: 'Password is required.' };
  }
  if (password.length < 15) {
    return { valid: false, reason: 'Password must be at least 15 characters long.' };
  }
  if (password.length > 256) {
    return { valid: false, reason: 'Password must be 256 characters or fewer.' };
  }
  const lowered = password.toLowerCase().trim();
  if (COMMON_WEAK_PASSWORDS.has(lowered)) {
    return { valid: false, reason: 'This password is too common. Choose a stronger passphrase.' };
  }
  if (/^(.)\1{14,}$/.test(password)) {
    return { valid: false, reason: 'Password cannot consist of a single repeated character.' };
  }
  if (email) {
    const localPart = normalizeEmail(email).split('@')[0];
    if (localPart && localPart.length >= 4 && lowered.includes(localPart)) {
      return { valid: false, reason: 'Password should not contain your email address.' };
    }
  }
  return { valid: true };
}

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456, // 19 MiB (OWASP baseline, safe for Hostinger shared RAM)
    timeCost: 2,
    parallelism: 1,
  });
}

export async function verifyPassword(hash: string, candidate: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, candidate);
  } catch {
    return false;
  }
}

export function needsPasswordRehash(hash: string): boolean {
  try {
    return argon2.needsRehash(hash, {
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
  } catch {
    return true;
  }
}

export function generateSecureToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function generateOtp(digits = 6): string {
  const max = 10 ** digits;
  return randomInt(0, max).toString().padStart(digits, '0');
}

export function hmacDigest(value: string, secret: string): string {
  return createHmac('sha256', secret).update(value, 'utf8').digest('hex');
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  try {
    return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

function deriveAesKey(rawKey: string): Buffer {
  return createHash('sha256').update(rawKey, 'utf8').digest();
}

export function encryptString(plaintext: string, rawKey: string): string {
  const key = deriveAesKey(rawKey);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${authTag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptString(ciphertext: string, rawKey: string): string {
  const [ivB64, tagB64, dataB64] = ciphertext.split('.');
  if (!ivB64 || !tagB64 || !dataB64) {
    throw new Error('Malformed encrypted payload');
  }
  const key = deriveAesKey(rawKey);
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64url')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function maskIpAddress(ip?: string): string {
  if (!ip) {
    return 'unknown';
  }
  const clean = ip.replace(/^::ffff:/, '').trim();
  if (clean.includes('.')) {
    const parts = clean.split('.');
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.*.*`;
    }
  }
  if (clean.includes(':')) {
    const parts = clean.split(':').filter(Boolean);
    return `${parts.slice(0, 3).join(':')}:*`;
  }
  return 'unknown';
}

export interface ParsedDeviceInfo {
  browser: string;
  os: string;
  deviceType: string;
  deviceName: string;
}

export function parseUserAgent(userAgent?: string): ParsedDeviceInfo {
  const ua = userAgent ?? '';
  let browser = 'Unknown browser';
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Google Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Mozilla Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  let os = 'Unknown OS';
  if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let deviceType = 'desktop';
  if (/iPad|Tablet/i.test(ua)) deviceType = 'tablet';
  else if (/Mobile|iPhone|Android/i.test(ua)) deviceType = 'mobile';

  return {
    browser,
    os,
    deviceType,
    deviceName: `${browser} on ${os}`,
  };
}

export function generateRecoveryCodes(count = 10): string[] {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const codes: string[] = [];
  for (let i = 0; i < count; i += 1) {
    let raw = '';
    for (let j = 0; j < 10; j += 1) {
      raw += alphabet[randomInt(0, alphabet.length)];
    }
    codes.push(`${raw.slice(0, 5)}-${raw.slice(5)}`);
  }
  return codes;
}
