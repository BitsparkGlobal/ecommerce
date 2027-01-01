export type EmailTemplateKey =
  | 'EMAIL_VERIFICATION_OTP'
  | 'EMAIL_VERIFICATION_RESEND'
  | 'WELCOME'
  | 'FIRST_LOGIN'
  | 'SUBSEQUENT_LOGIN'
  | 'NEW_DEVICE_LOGIN'
  | 'SUSPICIOUS_LOGIN'
  | 'ACCOUNT_LOCKED'
  | 'PASSWORD_RESET_REQUEST'
  | 'PASSWORD_RESET_CONFIRM'
  | 'PASSWORD_CHANGED'
  | 'EMAIL_CHANGE_REQUEST'
  | 'EMAIL_CHANGED'
  | 'EMPLOYEE_INVITATION'
  | 'EMPLOYEE_INVITATION_REMINDER'
  | 'EMPLOYEE_ACTIVATED'
  | 'OWNER_ACTIVATION'
  | 'MFA_ENABLED'
  | 'MFA_DISABLED'
  | 'AUTHENTICATOR_CHANGED'
  | 'PASSKEY_ADDED'
  | 'PASSKEY_REMOVED'
  | 'RECOVERY_CODES_REGENERATED'
  | 'RECOVERY_CODE_USED'
  | 'ACCOUNT_RECOVERY_INITIATED'
  | 'ACCOUNT_RECOVERY_COMPLETED'
  | 'LOGOUT_ALL_DEVICES'
  | 'SUSPICIOUS_SESSION_REVOKED'
  | 'ACCOUNT_SUSPENDED'
  | 'ACCOUNT_REACTIVATED';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export interface EmailTemplateData {
  displayName?: string;
  otp?: string;
  actionUrl?: string;
  actionLabel?: string;
  expiresInMinutes?: number;
  device?: string;
  browser?: string;
  os?: string;
  ipMasked?: string;
  timestamp?: string;
  timezone?: string;
  reason?: string;
  supportEmail?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderLayout(params: {
  eyebrow: string;
  heading: string;
  bodyParagraphs: string[];
  code?: string;
  actionUrl?: string;
  actionLabel?: string;
  details?: Array<{ label: string; value: string }>;
  footerNote: string;
  supportEmail: string;
}): { html: string; text: string } {
  const safeHeading = escapeHtml(params.heading);
  const safeEyebrow = escapeHtml(params.eyebrow);
  const safeFooter = escapeHtml(params.footerNote);
  const safeSupport = escapeHtml(params.supportEmail);

  const paragraphsHtml = params.bodyParagraphs
    .map(
      (p) =>
        `<p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#2b2625;">${escapeHtml(p)}</p>`,
    )
    .join('');

  const codeHtml = params.code
    ? `<div style="margin:24px 0;padding:18px;background:#f7f5f4;border:1px solid #e5e0de;text-align:center;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:28px;font-weight:700;letter-spacing:8px;color:#140a08;">${escapeHtml(params.code)}</div>`
    : '';

  const buttonHtml =
    params.actionUrl && params.actionLabel
      ? `<div style="margin:24px 0;"><a href="${escapeHtml(params.actionUrl)}" style="display:inline-block;padding:12px 24px;background:#140a08;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;">${escapeHtml(params.actionLabel)}</a></div>`
      : '';

  const detailsHtml =
    params.details && params.details.length > 0
      ? `<table role="presentation" style="width:100%;border-collapse:collapse;margin:18px 0;background:#f9f8f7;border:1px solid #ebe7e5;">${params.details
          .map(
            (d) =>
              `<tr><td style="padding:8px 12px;font-size:12px;color:#6d6562;width:140px;border-bottom:1px solid #ebe7e5;">${escapeHtml(d.label)}</td><td style="padding:8px 12px;font-size:12px;color:#140a08;font-weight:500;border-bottom:1px solid #ebe7e5;">${escapeHtml(d.value)}</td></tr>`,
          )
          .join('')}</table>`
      : '';

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px 12px;background:#f4f2f1;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e7e2df;">
    <div style="padding:20px 28px;border-bottom:1px solid #ece8e6;">
      <span style="font-family:Georgia,serif;font-size:18px;font-weight:600;color:#140a08;">Bitspark Global</span>
    </div>
    <div style="padding:28px;">
      <p style="margin:0 0 8px;font-size:11px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:#a02417;">${safeEyebrow}</p>
      <h1 style="margin:0 0 18px;font-family:Georgia,serif;font-size:24px;font-weight:600;color:#140a08;">${safeHeading}</h1>
      ${paragraphsHtml}
      ${codeHtml}
      ${buttonHtml}
      ${detailsHtml}
      <p style="margin:24px 0 0;font-size:12px;line-height:1.5;color:#6d6562;">${safeFooter}</p>
    </div>
    <div style="padding:16px 28px;border-top:1px solid #ece8e6;font-size:11px;color:#827a77;">
      Need help? Contact <a href="mailto:${safeSupport}" style="color:#140a08;">${safeSupport}</a>. &copy; 2027 Bitspark Global.
    </div>
  </div>
</body>
</html>`;

  const textLines = [
    `Bitspark Global — ${params.heading}`,
    '',
    ...params.bodyParagraphs,
    ...(params.code ? ['', `Verification code: ${params.code}`] : []),
    ...(params.actionUrl ? ['', `${params.actionLabel ?? 'Open link'}: ${params.actionUrl}`] : []),
    ...(params.details?.map((d) => `${d.label}: ${d.value}`) ?? []),
    '',
    params.footerNote,
    `Support: ${params.supportEmail}`,
  ];

  return { html, text: textLines.join('\n') };
}

interface TemplateConfig {
  subject: string;
  eyebrow: string;
  heading: string;
  body: (d: EmailTemplateData, greeting: string) => string[];
  footer: string;
}

const TEMPLATES: Record<EmailTemplateKey, TemplateConfig> = {
  EMAIL_VERIFICATION_OTP: {
    subject: 'Verify your Bitspark Global email address',
    eyebrow: 'Email Verification',
    heading: 'Confirm your email',
    body: (d, g) => [
      `${g}, enter the six-digit verification code below to activate your account.`,
      `This code expires in ${d.expiresInMinutes ?? 5} minutes and can be used once.`,
    ],
    footer: 'If you did not create a Bitspark Global account, you can safely ignore this email.',
  },
  EMAIL_VERIFICATION_RESEND: {
    subject: 'Your new Bitspark Global verification code',
    eyebrow: 'Email Verification',
    heading: 'New verification code',
    body: (d, g) => [
      `${g}, here is your new six-digit verification code. Any previous code has been invalidated.`,
      `This code expires in ${d.expiresInMinutes ?? 5} minutes.`,
    ],
    footer: 'Never share your verification code with anyone.',
  },
  WELCOME: {
    subject: 'Welcome to Bitspark Global',
    eyebrow: 'Account Activated',
    heading: 'Welcome aboard',
    body: (_d, g) => [
      `${g}, your email has been verified and your Bitspark Global account is now active.`,
      'You can manage your profile, security settings, and active devices anytime.',
    ],
    footer: 'Thank you for choosing Bitspark Global.',
  },
  FIRST_LOGIN: {
    subject: 'First sign-in to your Bitspark Global account',
    eyebrow: 'Security Notice',
    heading: 'First successful login',
    body: (_d, g) => [`${g}, this is the first sign-in recorded for your Bitspark Global account.`],
    footer:
      'If this was not you, change your password immediately and review your active sessions.',
  },
  SUBSEQUENT_LOGIN: {
    subject: 'New sign-in to your Bitspark Global account',
    eyebrow: 'Security Notice',
    heading: 'Sign-in detected',
    body: (_d, g) => [`${g}, a sign-in to your Bitspark Global account succeeded.`],
    footer: 'If you recognize this activity, no action is required.',
  },
  NEW_DEVICE_LOGIN: {
    subject: 'New device signed in to your Bitspark Global account',
    eyebrow: 'New Device',
    heading: 'New device detected',
    body: (_d, g) => [
      `${g}, your account was accessed from a device we have not seen before.`,
      'If this was not you, revoke the session and update your credentials immediately.',
    ],
    footer: 'Review your active devices inside Account Security.',
  },
  SUSPICIOUS_LOGIN: {
    subject: 'Suspicious sign-in activity on your account',
    eyebrow: 'Security Alert',
    heading: 'Unusual sign-in blocked or flagged',
    body: (d, g) => [
      `${g}, we detected unusual activity on your account${d.reason ? `: ${d.reason}` : '.'}`,
      'Additional verification may be required before accessing sensitive actions.',
    ],
    footer: 'If this was not you, reset your password immediately.',
  },
  ACCOUNT_LOCKED: {
    subject: 'Your Bitspark Global account was temporarily locked',
    eyebrow: 'Security Protection',
    heading: 'Account temporarily locked',
    body: (_d, g) => [
      `${g}, multiple unsuccessful sign-in attempts triggered a temporary security lock on your account.`,
      'You may retry after the cooldown period or initiate password recovery.',
    ],
    footer: 'Automatic lockouts protect your account against unauthorized access.',
  },
  PASSWORD_RESET_REQUEST: {
    subject: 'Reset your Bitspark Global password',
    eyebrow: 'Password Recovery',
    heading: 'Password reset request',
    body: (d, g) => [
      `${g}, use the button below to choose a new password for your account.`,
      `This single-use link expires in ${d.expiresInMinutes ?? 15} minutes.`,
    ],
    footer: 'If you did not request a password reset, you can safely ignore this email.',
  },
  PASSWORD_RESET_CONFIRM: {
    subject: 'Your Bitspark Global password has been reset',
    eyebrow: 'Password Recovery',
    heading: 'Password reset complete',
    body: (_d, g) => [
      `${g}, your password has been reset and all previous active sessions have been signed out.`,
    ],
    footer: 'If you did not make this change, contact support immediately.',
  },
  PASSWORD_CHANGED: {
    subject: 'Your Bitspark Global password was changed',
    eyebrow: 'Credential Update',
    heading: 'Password changed',
    body: (_d, g) => [
      `${g}, your account password was updated. Other active sessions were revoked for security.`,
    ],
    footer: 'If you did not authorize this change, contact support immediately.',
  },
  EMAIL_CHANGE_REQUEST: {
    subject: 'Confirm your new Bitspark Global email address',
    eyebrow: 'Email Change',
    heading: 'Verify new email',
    body: (d, g) => [
      `${g}, enter the verification code below to confirm your new email address.`,
      `This code expires in ${d.expiresInMinutes ?? 5} minutes.`,
    ],
    footer: 'Your current email remains active until verification succeeds.',
  },
  EMAIL_CHANGED: {
    subject: 'Your Bitspark Global email address was updated',
    eyebrow: 'Credential Update',
    heading: 'Email address changed',
    body: (_d, g) => [`${g}, the email address linked to your account has been updated.`],
    footer: 'If you did not request this change, contact support immediately.',
  },
  EMPLOYEE_INVITATION: {
    subject: 'You are invited to Bitspark Global',
    eyebrow: 'Team Invitation',
    heading: 'Accept your invitation',
    body: (d, g) => [
      `${g}, you have been invited to join the Bitspark Global management platform as an employee.`,
      `Use the secure link below to set up your account. It expires in ${d.expiresInMinutes ?? 2880} minutes.`,
    ],
    footer: 'Mandatory two-factor authentication is required for all staff accounts.',
  },
  EMPLOYEE_INVITATION_REMINDER: {
    subject: 'Reminder: Your Bitspark Global invitation is waiting',
    eyebrow: 'Team Invitation',
    heading: 'Invitation reminder',
    body: (_d, g) => [
      `${g}, this is a reminder to accept your Bitspark Global employee invitation and finish setup.`,
    ],
    footer: 'Contact your business owner if your invitation expires.',
  },
  EMPLOYEE_ACTIVATED: {
    subject: 'Your Bitspark Global staff account is active',
    eyebrow: 'Team Access',
    heading: 'Account activated',
    body: (_d, g) => [`${g}, your employee account setup and MFA enrollment are complete.`],
    footer: 'Your access reflects the permissions assigned to your account.',
  },
  OWNER_ACTIVATION: {
    subject: 'Activate your Bitspark Global Owner account',
    eyebrow: 'Owner Provisioning',
    heading: 'Activate Owner account',
    body: (d, g) => [
      `${g}, use this single-use link to set up your Bitspark Global Owner credentials.`,
      `This link expires in ${d.expiresInMinutes ?? 60} minutes. MFA enrollment is required before dashboard access.`,
    ],
    footer: 'If you were not expecting this provisioning link, contact technical support.',
  },
  MFA_ENABLED: {
    subject: 'Two-factor authentication enabled',
    eyebrow: 'MFA Update',
    heading: 'Two-factor authentication is on',
    body: (_d, g) => [
      `${g}, an authenticator app is now protecting your Bitspark Global account.`,
      'Store your recovery codes safely offline.',
    ],
    footer: 'If you did not enable MFA, secure your account immediately.',
  },
  MFA_DISABLED: {
    subject: 'Two-factor authentication disabled',
    eyebrow: 'Security Alert',
    heading: 'Two-factor authentication turned off',
    body: (_d, g) => [`${g}, two-factor authentication was disabled on your account.`],
    footer: 'We recommend keeping MFA enabled at all times.',
  },
  AUTHENTICATOR_CHANGED: {
    subject: 'Your authenticator application was updated',
    eyebrow: 'MFA Update',
    heading: 'Authenticator changed',
    body: (_d, g) => [`${g}, your TOTP authenticator credential was replaced.`],
    footer: 'If you did not perform this action, contact support immediately.',
  },
  PASSKEY_ADDED: {
    subject: 'A new passkey was added to your account',
    eyebrow: 'Passkey Update',
    heading: 'Passkey registered',
    body: (_d, g) => [`${g}, a new passkey has been added for signing in to your account.`],
    footer: 'Manage your passkeys anytime inside Account Security.',
  },
  PASSKEY_REMOVED: {
    subject: 'A passkey was removed from your account',
    eyebrow: 'Passkey Update',
    heading: 'Passkey removed',
    body: (_d, g) => [`${g}, a passkey was removed from your Bitspark Global account.`],
    footer: 'If you did not remove this passkey, review your active sessions immediately.',
  },
  RECOVERY_CODES_REGENERATED: {
    subject: 'New recovery codes were generated',
    eyebrow: 'MFA Update',
    heading: 'Recovery codes regenerated',
    body: (_d, g) => [
      `${g}, a new set of single-use recovery codes was generated. All previous codes are now invalid.`,
    ],
    footer: 'For security, recovery codes are never sent by email.',
  },
  RECOVERY_CODE_USED: {
    subject: 'A recovery code was used on your account',
    eyebrow: 'Security Alert',
    heading: 'Recovery code consumed',
    body: (_d, g) => [
      `${g}, a single-use recovery code was used to verify access to your account.`,
    ],
    footer: 'If this was not you, revoke all sessions and rotate your credentials immediately.',
  },
  ACCOUNT_RECOVERY_INITIATED: {
    subject: 'Account recovery started',
    eyebrow: 'Account Recovery',
    heading: 'Recovery initiated',
    body: (_d, g) => [`${g}, an account recovery request was initiated for your account.`],
    footer: 'If you did not start recovery, secure your email and contact support.',
  },
  ACCOUNT_RECOVERY_COMPLETED: {
    subject: 'Account recovery completed',
    eyebrow: 'Account Recovery',
    heading: 'Recovery complete',
    body: (_d, g) => [`${g}, your account recovery process has been completed.`],
    footer: 'Review your active devices and security settings.',
  },
  LOGOUT_ALL_DEVICES: {
    subject: 'Signed out from all devices',
    eyebrow: 'Session Security',
    heading: 'All sessions revoked',
    body: (_d, g) => [`${g}, every active session on your account has been signed out.`],
    footer: 'You will need to sign in again on each device.',
  },
  SUSPICIOUS_SESSION_REVOKED: {
    subject: 'A suspicious session was automatically revoked',
    eyebrow: 'Security Alert',
    heading: 'Session revoked for safety',
    body: (d, g) => [
      `${g}, we detected refresh token reuse or suspicious activity${d.reason ? ` (${d.reason})` : ''} and revoked the affected session family.`,
    ],
    footer: 'Please sign in again and consider updating your password.',
  },
  ACCOUNT_SUSPENDED: {
    subject: 'Your Bitspark Global account has been suspended',
    eyebrow: 'Account Status',
    heading: 'Account suspended',
    body: (d, g) => [
      `${g}, your account has been suspended and all active sessions have been revoked.`,
      ...(d.reason ? [`Reason: ${d.reason}`] : []),
    ],
    footer: 'Contact support if you believe this was a mistake.',
  },
  ACCOUNT_REACTIVATED: {
    subject: 'Your Bitspark Global account has been reactivated',
    eyebrow: 'Account Status',
    heading: 'Account reactivated',
    body: (_d, g) => [`${g}, your account is active again and ready for sign-in.`],
    footer: 'Welcome back to Bitspark Global.',
  },
};

export function renderEmailTemplate(key: EmailTemplateKey, data: EmailTemplateData): RenderedEmail {
  const tpl = TEMPLATES[key];
  const greeting = data.displayName ? `Hello ${data.displayName}` : 'Hello';
  const supportEmail = data.supportEmail ?? 'support@bitsparkglobal.com';

  const details: Array<{ label: string; value: string }> = [];
  if (data.timestamp) details.push({ label: 'Date / Time', value: data.timestamp });
  if (data.timezone) details.push({ label: 'Timezone', value: data.timezone });
  if (data.browser) details.push({ label: 'Browser', value: data.browser });
  if (data.os) details.push({ label: 'Operating System', value: data.os });
  if (data.device) details.push({ label: 'Device', value: data.device });
  if (data.ipMasked) details.push({ label: 'IP Address', value: data.ipMasked });

  const { html, text } = renderLayout({
    eyebrow: tpl.eyebrow,
    heading: tpl.heading,
    bodyParagraphs: tpl.body(data, greeting),
    code: data.otp,
    actionUrl: data.actionUrl,
    actionLabel: data.actionLabel,
    details,
    footerNote: tpl.footer,
    supportEmail,
  });

  return { subject: tpl.subject, html, text };
}
