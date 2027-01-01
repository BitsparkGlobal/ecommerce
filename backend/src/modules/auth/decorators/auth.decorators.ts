import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { RoleCode } from '../../identity/identity.service';
import type { AuthUser } from '../auth.types';

export const IS_PUBLIC_KEY = 'auth:isPublic';
export const ROLES_KEY = 'auth:roles';
export const PERMISSIONS_KEY = 'auth:permissions';
export const REQUIRE_MFA_KEY = 'auth:requireMfa';
export const REQUIRE_RECENT_AUTH_KEY = 'auth:requireRecentAuth';

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
export const Roles = (...roles: RoleCode[]) => SetMetadata(ROLES_KEY, roles);
export const Permissions = (...permissions: string[]) => SetMetadata(PERMISSIONS_KEY, permissions);
export const RequireMfa = () => SetMetadata(REQUIRE_MFA_KEY, true);
export const RequireRecentAuth = (maxAgeSec = 600) =>
  SetMetadata(REQUIRE_RECENT_AUTH_KEY, maxAgeSec);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser => {
    const request = ctx.switchToHttp().getRequest<{ user: AuthUser }>();
    return request.user;
  },
);
