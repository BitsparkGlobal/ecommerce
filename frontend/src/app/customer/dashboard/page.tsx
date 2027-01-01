'use client';

import Link from 'next/link';
import { DashboardShell } from '@/features/auth/components/dashboard-shell';

export default function CustomerDashboardPage() {
  return (
    <DashboardShell title="Customer Dashboard" allowedRoles={['CUSTOMER', 'OWNER', 'EMPLOYEE']}>
      {(user) => (
        <section className="border border-[#e5e0de] bg-white p-6">
          <p className="text-xs font-semibold tracking-wider text-emerald-700 uppercase">
            Verified Customer
          </p>
          <h2 className="mt-2 font-serif text-xl">Welcome back, {user.displayName}</h2>
          <p className="mt-2 text-sm text-[#6f6764]">
            Manage your security credentials, passkeys, and active sessions below.
          </p>
          <div className="mt-5">
            <Link
              href="/account/security"
              className="bg-[#140a08] px-4 py-2 text-xs font-medium text-white"
            >
              Manage Security
            </Link>
          </div>
        </section>
      )}
    </DashboardShell>
  );
}
