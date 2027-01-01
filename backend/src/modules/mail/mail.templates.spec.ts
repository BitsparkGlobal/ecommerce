import { type EmailTemplateKey, renderEmailTemplate } from './mail.templates';

const ALL_KEYS: EmailTemplateKey[] = [
  'EMAIL_VERIFICATION_OTP',
  'EMAIL_VERIFICATION_RESEND',
  'WELCOME',
  'FIRST_LOGIN',
  'SUBSEQUENT_LOGIN',
  'NEW_DEVICE_LOGIN',
  'SUSPICIOUS_LOGIN',
  'ACCOUNT_LOCKED',
  'PASSWORD_RESET_REQUEST',
  'PASSWORD_RESET_CONFIRM',
  'PASSWORD_CHANGED',
  'EMAIL_CHANGE_REQUEST',
  'EMAIL_CHANGED',
  'EMPLOYEE_INVITATION',
  'EMPLOYEE_INVITATION_REMINDER',
  'EMPLOYEE_ACTIVATED',
  'OWNER_ACTIVATION',
  'MFA_ENABLED',
  'MFA_DISABLED',
  'AUTHENTICATOR_CHANGED',
  'PASSKEY_ADDED',
  'PASSKEY_REMOVED',
  'RECOVERY_CODES_REGENERATED',
  'RECOVERY_CODE_USED',
  'ACCOUNT_RECOVERY_INITIATED',
  'ACCOUNT_RECOVERY_COMPLETED',
  'LOGOUT_ALL_DEVICES',
  'SUSPICIOUS_SESSION_REVOKED',
  'ACCOUNT_SUSPENDED',
  'ACCOUNT_REACTIVATED',
];

describe('mail.templates', () => {
  it('renders HTML and plain text for all 30 transactional email templates', () => {
    for (const key of ALL_KEYS) {
      const rendered = renderEmailTemplate(key, {
        displayName: 'Test User',
        otp: '123456',
        actionUrl: 'https://ecommerce.bitsparkglobal.com/account/security',
        actionLabel: 'Open',
      });
      expect(rendered.subject.length).toBeGreaterThan(5);
      expect(rendered.html).toContain('Bitspark Global');
      expect(rendered.text).toContain('Bitspark Global');
    }
  });

  it('escapes HTML injection inside dynamic template values', () => {
    const rendered = renderEmailTemplate('WELCOME', {
      displayName: '<script>alert("xss")</script>',
    });
    expect(rendered.html).not.toContain('<script>');
    expect(rendered.html).toContain('&lt;script&gt;');
  });
});
