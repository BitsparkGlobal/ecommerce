import { isPrivilegedStaffRole, resolveDashboardRoute, ROLE_CODES } from './identity.service';

describe('identity roles & routing', () => {
  it('defines strictly OWNER, EMPLOYEE, USER, CUSTOMER without ADMIN or SUPER_ADMIN', () => {
    const codes = Object.values(ROLE_CODES);
    expect(codes).toEqual(['OWNER', 'EMPLOYEE', 'USER', 'CUSTOMER']);
    expect(codes).not.toContain('ADMIN');
    expect(codes).not.toContain('SUPER_ADMIN');
  });

  it('resolves dashboard routes server-authoritatively', () => {
    expect(resolveDashboardRoute(['OWNER'])).toBe('/admin/dashboard');
    expect(resolveDashboardRoute(['EMPLOYEE'])).toBe('/admin/dashboard');
    expect(resolveDashboardRoute(['OWNER', 'CUSTOMER'])).toBe('/admin/dashboard');
    expect(resolveDashboardRoute(['CUSTOMER'])).toBe('/customer/dashboard');
    expect(resolveDashboardRoute(['USER'])).toBe('/user/dashboard');
    expect(resolveDashboardRoute([])).toBe('/auth/login');
  });

  it('identifies privileged staff roles accurately', () => {
    expect(isPrivilegedStaffRole(['OWNER'])).toBe(true);
    expect(isPrivilegedStaffRole(['EMPLOYEE'])).toBe(true);
    expect(isPrivilegedStaffRole(['USER'])).toBe(false);
    expect(isPrivilegedStaffRole(['CUSTOMER'])).toBe(false);
  });
});
