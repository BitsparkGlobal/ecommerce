import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import type { AppEnv } from '../../../config/env.schema';
import { PrismaService } from '../../../database/prisma.service';
import { MailService } from '../../mail/mail.service';
import { SecurityService } from '../../security/security.service';
import { ChallengeService } from './challenge.service';

@Injectable()
export class PasskeyService {
  private readonly rpID: string;
  private readonly rpName: string;
  private readonly expectedOrigin: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<AppEnv, true>,
    private readonly challenges: ChallengeService,
    private readonly mail: MailService,
    private readonly security: SecurityService,
  ) {
    const isProd = this.config.get('NODE_ENV', { infer: true }) === 'production';
    this.rpID =
      this.config.get('WEBAUTHN_RP_ID', { infer: true }) ??
      (isProd ? 'ecommerce.bitsparkglobal.com' : 'localhost');
    this.rpName = this.config.get('WEBAUTHN_RP_NAME', { infer: true });
    this.expectedOrigin =
      this.config.get('WEBAUTHN_ORIGIN', { infer: true }) ??
      this.config.get('FRONTEND_URL', { infer: true }) ??
      (isProd ? 'https://ecommerce.bitsparkglobal.com' : 'http://localhost:3000');
  }

  async createRegistrationOptions(userId: string, email: string, displayName: string) {
    const existing = await this.prisma.passkeyCredential.findMany({ where: { userId } });

    const options = await generateRegistrationOptions({
      rpName: this.rpName,
      rpID: this.rpID,
      userName: email,
      userDisplayName: displayName,
      attestationType: 'none',
      excludeCredentials: existing.map((cred) => ({
        id: cred.credentialId,
        transports: cred.transports
          ? (JSON.parse(cred.transports) as AuthenticatorTransport[])
          : undefined,
      })),
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'preferred',
      },
    });

    const { challengeId } = await this.challenges.createSimpleChallenge({
      userId,
      email,
      purpose: 'PASSKEY_REG',
      ttlSec: 300,
      metadata: { webauthnChallenge: options.challenge },
    });

    return { challengeId, options };
  }

  async verifyRegistration(params: {
    userId: string;
    email: string;
    displayName: string;
    challengeId: string;
    response: Record<string, unknown>;
    name?: string;
  }) {
    const challenge = await this.challenges.getActiveChallenge(params.challengeId, 'PASSKEY_REG');
    if (challenge.userId !== params.userId || !challenge.metadataJson) {
      throw new BadRequestException('Invalid passkey registration challenge.');
    }

    const { webauthnChallenge } = JSON.parse(challenge.metadataJson) as {
      webauthnChallenge: string;
    };

    const verification = await verifyRegistrationResponse({
      response: params.response as unknown as RegistrationResponseJSON,
      expectedChallenge: webauthnChallenge,
      expectedOrigin: this.expectedOrigin,
      expectedRPID: this.rpID,
    });

    if (!verification.verified || !verification.registrationInfo) {
      throw new BadRequestException('Passkey verification failed.');
    }

    await this.challenges.consumeChallengeById(challenge.id);

    const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
    const saved = await this.prisma.passkeyCredential.create({
      data: {
        userId: params.userId,
        credentialId: credential.id,
        publicKey: Buffer.from(credential.publicKey).toString('base64url'),
        counter: BigInt(credential.counter),
        transports: credential.transports ? JSON.stringify(credential.transports) : null,
        deviceType: credentialDeviceType,
        backedUp: credentialBackedUp,
        name: params.name?.trim() || 'Passkey',
      },
      select: {
        id: true,
        name: true,
        deviceType: true,
        backedUp: true,
        createdAt: true,
      },
    });

    await this.security.recordEvent({
      actorUserId: params.userId,
      subjectUserId: params.userId,
      eventType: 'PASSKEY_REGISTERED',
      result: 'SUCCESS',
      metadata: { passkeyId: saved.id, name: saved.name },
    });

    await this.mail.queueEmail({
      idempotencyKey: `passkey-added:${saved.id}`,
      recipientEmail: params.email,
      templateKey: 'PASSKEY_ADDED',
      data: { displayName: params.displayName, timestamp: new Date().toISOString() },
    });

    return saved;
  }

  async createAuthenticationOptions(email?: string) {
    let userId: string | undefined;
    let allowCredentials: Array<{ id: string; transports?: AuthenticatorTransport[] }> = [];

    if (email) {
      const user = await this.prisma.user.findUnique({
        where: { normalizedEmail: email.trim().toLowerCase() },
        include: { passkeyCredentials: true },
      });
      if (user && user.passkeyCredentials.length > 0) {
        userId = user.id;
        allowCredentials = user.passkeyCredentials.map((cred) => ({
          id: cred.credentialId,
          transports: cred.transports
            ? (JSON.parse(cred.transports) as AuthenticatorTransport[])
            : undefined,
        }));
      }
    }

    const options = await generateAuthenticationOptions({
      rpID: this.rpID,
      userVerification: 'preferred',
      allowCredentials,
    });

    const { challengeId } = await this.challenges.createSimpleChallenge({
      userId,
      email: email?.trim().toLowerCase(),
      purpose: 'PASSKEY_AUTH',
      ttlSec: 300,
      metadata: { webauthnChallenge: options.challenge },
    });

    return { challengeId, options };
  }

  async verifyAuthentication(challengeId: string, response: Record<string, unknown>) {
    const challenge = await this.challenges.getActiveChallenge(challengeId, 'PASSKEY_AUTH');
    if (!challenge.metadataJson) {
      throw new BadRequestException('Invalid passkey authentication challenge.');
    }

    const { webauthnChallenge } = JSON.parse(challenge.metadataJson) as {
      webauthnChallenge: string;
    };
    const rawId = typeof response.id === 'string' ? response.id : '';
    const cred = await this.prisma.passkeyCredential.findUnique({
      where: { credentialId: rawId },
      include: { user: { include: { profile: true } } },
    });

    if (!cred) {
      throw new BadRequestException('Passkey credential not recognized.');
    }

    const verification = await verifyAuthenticationResponse({
      response: response as unknown as AuthenticationResponseJSON,
      expectedChallenge: webauthnChallenge,
      expectedOrigin: this.expectedOrigin,
      expectedRPID: this.rpID,
      credential: {
        id: cred.credentialId,
        publicKey: new Uint8Array(Buffer.from(cred.publicKey, 'base64url')),
        counter: Number(cred.counter),
        transports: cred.transports
          ? (JSON.parse(cred.transports) as AuthenticatorTransport[])
          : undefined,
      },
    });

    if (!verification.verified) {
      throw new BadRequestException('Passkey authentication failed.');
    }

    await this.challenges.consumeChallengeById(challenge.id);
    await this.prisma.passkeyCredential.update({
      where: { id: cred.id },
      data: {
        counter: BigInt(verification.authenticationInfo.newCounter),
        lastUsedAt: new Date(),
      },
    });

    return cred.user;
  }

  async listPasskeys(userId: string) {
    return this.prisma.passkeyCredential.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        deviceType: true,
        backedUp: true,
        lastUsedAt: true,
        createdAt: true,
      },
    });
  }

  async renamePasskey(userId: string, passkeyId: string, name: string) {
    const updated = await this.prisma.passkeyCredential.updateMany({
      where: { id: passkeyId, userId },
      data: { name: name.trim() },
    });
    if (updated.count === 0) {
      throw new NotFoundException('Passkey not found.');
    }
    return { updated: true };
  }

  async removePasskey(userId: string, email: string, displayName: string, passkeyId: string) {
    const deleted = await this.prisma.passkeyCredential.deleteMany({
      where: { id: passkeyId, userId },
    });
    if (deleted.count === 0) {
      throw new NotFoundException('Passkey not found.');
    }

    await this.security.recordEvent({
      actorUserId: userId,
      subjectUserId: userId,
      eventType: 'PASSKEY_REMOVED',
      result: 'WARNING',
      riskLevel: 'MEDIUM',
      metadata: { passkeyId },
    });

    await this.mail.queueEmail({
      idempotencyKey: `passkey-removed:${passkeyId}:${Date.now()}`,
      recipientEmail: email,
      templateKey: 'PASSKEY_REMOVED',
      data: { displayName, timestamp: new Date().toISOString() },
    });

    return { removed: true };
  }
}
