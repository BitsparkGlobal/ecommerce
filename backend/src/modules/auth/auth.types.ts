export type AuthNextStep =
  | 'AUTHENTICATED'
  | 'EMAIL_VERIFICATION_REQUIRED'
  | 'PASSWORD_SETUP_REQUIRED'
  | 'MFA_SETUP_REQUIRED'
  | 'MFA_VERIFICATION_REQUIRED'
  | 'DEVICE_VERIFICATION_REQUIRED'
  | 'RECOVERY_REQUIRED'
  | 'TEMPORARILY_LOCKED'
  | 'SUSPENDED'
  | 'REAUTHENTICATION_REQUIRED'
  | 'SESSION_EXPIRED';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  roles: string[];
  permissions: string[];
  sessionId: string;
  mfaVerified: boolean;
  hasMfaEnabled: boolean;
  lastAuthAt: Date;
  dashboardRoute: string;
  accountStatus: string;
}

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  jti: string;
  ver: number;
  mfa: boolean;
}

export interface RequestMeta {
  ip?: string;
  ipMasked: string;
  userAgent: string;
  browser: string;
  os: string;
  deviceType: string;
  deviceName: string;
  correlationId?: string;
}
