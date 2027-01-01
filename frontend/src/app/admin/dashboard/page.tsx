'use client';

import Link from 'next/link';
import { DashboardShell } from '@/features/auth/components/dashboard-shell';

export default function AdminDashboardPage() {
  return (
    <DashboardShell title="Management Dashboard" allowedRoles={['OWNER', 'EMPLOYEE']}>
      {(user) => (
        <div className="grid gap-6 md:grid-cols-2">
          <section className="border border-[#e5e0de] bg-white p-6">
            <p className="text-xs font-semibold tracking-wider text-[#a02417] uppercase">
              Authorized Identity
            </p>
            <h2 className="mt-2 font-serif text-xl">{user.displayName}</h2>
            <p className="mt-1 text-xs text-[#6f6764]">Roles: {user.roles.join(', ')}</p>
            <p className="mt-1 text-xs text-[#6f6764]">
              MFA Status: {user.hasMfaEnabled ? 'Enabled' : 'Setup required'}
            </p>
          </section>

          <section className="border border-[#e5e0de] bg-white p-6">
            <p className="text-xs font-semibold tracking-wider text-[#6f6764] uppercase">
              Permissions
            </p>
            <ul className="mt-3 space-y-1 text-xs text-[#2b2625]">
              {user.permissions.map((perm) => (
                <li key={perm} className="font-mono">
                  {perm}
                </li>
              ))}
            </ul>
            <div className="mt-5">
              <Link
                href="/account/security"
                className="inline-block bg-[#140a08] px-4 py-2 text-xs font-medium text-white"
              >
                Manage Security Settings
              </Link>
            </div>
          </section>
        </div>
      )}
    </DashboardShell>
  );
}
