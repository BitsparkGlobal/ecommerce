'use client';

import Link from 'next/link';
import { DashboardShell } from '@/features/auth/components/dashboard-shell';

export default function UserDashboardPage() {
  return (
    <DashboardShell title="My Account" allowedRoles={['USER', 'CUSTOMER', 'OWNER', 'EMPLOYEE']}>
      {(user) => (
        <section className="border border-[#e5e0de] bg-white p-6">
          <h2 className="font-serif text-xl">Welcome, {user.displayName}</h2>
          <p className="mt-2 text-sm text-[#6f6764]">
            Your Bitspark Global account is active. Complete your first qualifying purchase to
            unlock Customer status automatically.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              href="/account/security"
              className="bg-[#140a08] px-4 py-2 text-xs font-medium text-white"
            >
              Account Security
            </Link>
            <Link
              href="/account/security/sessions"
              className="border border-[#d8d2cf] px-4 py-2 text-xs font-medium text-[#140a08]"
            >
              Active Devices
            </Link>
          </div>
        </section>
      )}
    </DashboardShell>
  );
}
