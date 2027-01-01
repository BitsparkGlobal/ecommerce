import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { AuthUser } from '../auth.types';
import {
  IS_PUBLIC_KEY,
  PERMISSIONS_KEY,
  REQUIRE_MFA_KEY,
  REQUIRE_RECENT_AUTH_KEY,
  ROLES_KEY,
} from '../decorators/auth.decorators';
import { SessionService } from '../services/session.service';

export const ACCESS_COOKIE_NAME = 'bsg_access_token';
export const REFRESH_COOKIE_NAME = 'bsg_refresh_token';

interface RequestWithAuth extends Request {
  user?: AuthUser;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessionService: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithAuth>();
    const authHeader = request.headers.authorization;
    const bearerToken =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : undefined;
    const cookieToken =
      typeof request.cookies?.[ACCESS_COOKIE_NAME] === 'string'
        ? (request.cookies[ACCESS_COOKIE_NAME] as string)
        : undefined;

    const token = bearerToken || cookieToken;
    if (!token) {
      throw new UnauthorizedException('Authentication required.');
    }

    request.user = await this.sessionService.validateAccessToken(token);
    return true;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) {
      return true;
    }
    const { user } = context.switchToHttp().getRequest<RequestWithAuth>();
    if (!user || !required.some((role) => user.roles.includes(role))) {
      throw new ForbiddenException('Insufficient role privileges.');
    }
    return true;
  }
}

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) {
      return true;
    }
    const { user } = context.switchToHttp().getRequest<RequestWithAuth>();
    if (!user || !required.every((perm) => user.permissions.includes(perm))) {
      throw new ForbiddenException('Insufficient permission.');
    }
    return true;
  }
}

@Injectable()
export class MfaGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requireMfa = this.reflector.getAllAndOverride<boolean>(REQUIRE_MFA_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requireMfa) {
      return true;
    }
    const { user } = context.switchToHttp().getRequest<RequestWithAuth>();
    if (!user || !user.mfaVerified) {
      throw new ForbiddenException({
        message: 'Two-factor authentication is required for this action.',
        nextStep: 'MFA_VERIFICATION_REQUIRED',
      });
    }
    return true;
  }
}

@Injectable()
export class RecentAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const maxAgeSec = this.reflector.getAllAndOverride<number>(REQUIRE_RECENT_AUTH_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!maxAgeSec) {
      return true;
    }
    const { user } = context.switchToHttp().getRequest<RequestWithAuth>();
    if (!user) {
      throw new UnauthorizedException('Authentication required.');
    }
    const ageMs = Date.now() - user.lastAuthAt.getTime();
    if (ageMs > maxAgeSec * 1000) {
      throw new ForbiddenException({
        message: 'Please confirm your password to continue.',
        nextStep: 'REAUTHENTICATION_REQUIRED',
      });
    }
    return true;
  }
}
