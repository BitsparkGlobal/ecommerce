import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { SecurityService } from '../security/security.service';

export const ROLE_CODES = {
  OWNER: 'OWNER',
  EMPLOYEE: 'EMPLOYEE',
  USER: 'USER',
  CUSTOMER: 'CUSTOMER',
} as const;

export type RoleCode = (typeof ROLE_CODES)[keyof typeof ROLE_CODES];

export const CORE_PERMISSIONS = [
  { code: 'dashboard.admin.access', description: 'Access the management dashboard shell' },
  { code: 'employees.invite', description: 'Invite and manage employee onboarding invitations' },
  { code: 'security.events.read', description: 'View organization security audit events' },
  { code: 'account.security.manage', description: 'Manage own sessions, MFA, and passkeys' },
] as const;

const ROLE_DEFINITIONS: Array<{
  code: RoleCode;
  name: string;
  description: string;
  permissions: string[];
}> = [
  {
    code: ROLE_CODES.OWNER,
    name: 'Business Owner',
    description: 'Full authorized business and security management access.',
    permissions: CORE_PERMISSIONS.map((p) => p.code),
  },
  {
    code: ROLE_CODES.EMPLOYEE,
    name: 'Employee',
    description: 'Permission-based staff access to the management dashboard.',
    permissions: ['dashboard.admin.access', 'account.security.manage'],
  },
  {
    code: ROLE_CODES.USER,
    name: 'Registered User',
    description: 'Registered shopper prior to first qualifying purchase.',
    permissions: ['account.security.manage'],
  },
  {
    code: ROLE_CODES.CUSTOMER,
    name: 'Customer',
    description: 'Registered shopper with at least one qualifying purchase.',
    permissions: ['account.security.manage'],
  },
];

export function isPrivilegedStaffRole(roles: readonly string[]): boolean {
  return roles.includes(ROLE_CODES.OWNER) || roles.includes(ROLE_CODES.EMPLOYEE);
}

export function resolveDashboardRoute(roles: readonly string[]): string {
  if (roles.includes(ROLE_CODES.OWNER) || roles.includes(ROLE_CODES.EMPLOYEE)) {
    return '/admin/dashboard';
  }
  if (roles.includes(ROLE_CODES.CUSTOMER)) {
    return '/customer/dashboard';
  }
  if (roles.includes(ROLE_CODES.USER)) {
    return '/user/dashboard';
  }
  return '/auth/login';
}

@Injectable()
export class IdentityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly security: SecurityService,
  ) {}

  async ensureBaseRolesAndPermissions(): Promise<void> {
    for (const perm of CORE_PERMISSIONS) {
      await this.prisma.permission.upsert({
        where: { code: perm.code },
        create: { code: perm.code, description: perm.description },
        update: { description: perm.description },
      });
    }

    for (const def of ROLE_DEFINITIONS) {
      const role = await this.prisma.role.upsert({
        where: { code: def.code },
        create: { code: def.code, name: def.name, description: def.description },
        update: { name: def.name, description: def.description },
      });

      for (const permCode of def.permissions) {
        const permission = await this.prisma.permission.findUnique({ where: { code: permCode } });
        if (!permission) continue;
        await this.prisma.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: role.id, permissionId: permission.id } },
          create: { roleId: role.id, permissionId: permission.id },
          update: {},
        });
      }
    }
  }

  async assignRole(userId: string, roleCode: RoleCode, assignedById?: string): Promise<void> {
    const role = await this.prisma.role.findUnique({ where: { code: roleCode } });
    if (!role) {
      await this.ensureBaseRolesAndPermissions();
    }
    const resolved = await this.prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    await this.prisma.userRole.upsert({
      where: { userId_roleId: { userId, roleId: resolved.id } },
      create: { userId, roleId: resolved.id, assignedById },
      update: {},
    });
  }

  async getUserAccess(userId: string): Promise<{ roles: string[]; permissions: string[] }> {
    const assignments = await this.prisma.userRole.findMany({
      where: { userId },
      include: {
        role: {
          include: {
            permissions: {
              include: { permission: true },
            },
          },
        },
      },
    });

    const roles = assignments.map((a) => a.role.code);
    const permissions = Array.from(
      new Set(assignments.flatMap((a) => a.role.permissions.map((rp) => rp.permission.code))),
    );
    return { roles, permissions };
  }

  /**
   * Server-authoritative, transaction-safe, idempotent USER -> CUSTOMER qualification.
   * Never removes OWNER or EMPLOYEE roles when a staff member makes a purchase.
   */
  async qualifyShopperAsCustomer(
    userId: string,
    qualifyingOrderRef: string,
  ): Promise<{ qualified: boolean; alreadyCustomer: boolean }> {
    await this.ensureBaseRolesAndPermissions();

    const result = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: userId },
        include: { roles: { include: { role: true } } },
      });
      if (!user) {
        return { qualified: false, alreadyCustomer: false };
      }

      const roleCodes = user.roles.map((r) => r.role.code);
      if (roleCodes.includes(ROLE_CODES.CUSTOMER) && user.firstPurchaseAt) {
        return { qualified: false, alreadyCustomer: true };
      }

      const customerRole = await tx.role.findUniqueOrThrow({
        where: { code: ROLE_CODES.CUSTOMER },
      });

      await tx.userRole.upsert({
        where: { userId_roleId: { userId, roleId: customerRole.id } },
        create: { userId, roleId: customerRole.id },
        update: {},
      });

      if (!user.firstPurchaseAt) {
        await tx.user.update({
          where: { id: userId },
          data: { firstPurchaseAt: new Date() },
        });
      }

      return { qualified: true, alreadyCustomer: false };
    });

    if (result.qualified) {
      await this.security.recordEvent({
        subjectUserId: userId,
        eventType: 'CUSTOMER_QUALIFIED',
        result: 'SUCCESS',
        metadata: { qualifyingOrderRef },
      });
    }

    return result;
  }

  async countActiveOwners(): Promise<number> {
    return this.prisma.user.count({
      where: {
        accountStatus: 'ACTIVE',
        roles: { some: { role: { code: ROLE_CODES.OWNER } } },
      },
    });
  }
}
