import {
  decryptString,
  encryptString,
  generateOtp,
  generateRecoveryCodes,
  hashPassword,
  hmacDigest,
  maskIpAddress,
  normalizeEmail,
  parseUserAgent,
  timingSafeEqualHex,
  validatePasswordPolicy,
  verifyPassword,
} from './crypto.util';

describe('crypto.util', () => {
  it('normalizes email addresses', () => {
    expect(normalizeEmail('  User@BitsparkGlobal.COM  ')).toBe('user@bitsparkglobal.com');
  });

  it('enforces strong 15+ character password policy', () => {
    expect(validatePasswordPolicy('short').valid).toBe(false);
    expect(validatePasswordPolicy('password1234567').valid).toBe(false);
    expect(validatePasswordPolicy('aaaaaaaaaaaaaaa').valid).toBe(false);
    expect(validatePasswordPolicy('my-shafisani-passphrase', 'shafisani@example.com').valid).toBe(
      false,
    );
    expect(
      validatePasswordPolicy('correct-horse-battery-staple-2027', 'buyer@example.com').valid,
    ).toBe(true);
  });

  it('hashes and verifies passwords using Argon2id', async () => {
    const hash = await hashPassword('a-very-strong-unicode-passphrase-éüñ');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(hash, 'a-very-strong-unicode-passphrase-éüñ')).toBe(true);
    expect(await verifyPassword(hash, 'wrong-passphrase-definitely-not-matching')).toBe(false);
  });

  it('generates 6-digit OTPs and performs timing-safe HMAC checks', () => {
    const otp = generateOtp(6);
    expect(otp).toMatch(/^\d{6}$/);
    const d1 = hmacDigest(otp, 'test-secret-key-at-least-32-chars-long');
    const d2 = hmacDigest(otp, 'test-secret-key-at-least-32-chars-long');
    expect(timingSafeEqualHex(d1, d2)).toBe(true);
    expect(
      timingSafeEqualHex(d1, hmacDigest('000000', 'test-secret-key-at-least-32-chars-long')),
    ).toBe(false);
  });

  it('encrypts and decrypts payloads with AES-256-GCM', () => {
    const key = 'test-aes-256-gcm-encryption-key-material';
    const ciphertext = encryptString('TOTP-SECRET-BASE32', key);
    expect(ciphertext).not.toContain('TOTP-SECRET-BASE32');
    expect(decryptString(ciphertext, key)).toBe('TOTP-SECRET-BASE32');
  });

  it('generates 10 unique recovery codes', () => {
    const codes = generateRecoveryCodes(10);
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    expect(codes[0]).toMatch(/^[A-Z0-9]{5}-[A-Z0-9]{5}$/);
  });

  it('masks IP addresses and parses user agent strings', () => {
    expect(maskIpAddress('::ffff:192.168.10.25')).toBe('192.168.*.*');
    expect(maskIpAddress('2001:db8:85a3::8a2e:370:7334')).toBe('2001:db8:85a3:*');
    const device = parseUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36',
    );
    expect(device.browser).toBe('Google Chrome');
    expect(device.os).toBe('Windows');
    expect(device.deviceType).toBe('desktop');
  });
});
