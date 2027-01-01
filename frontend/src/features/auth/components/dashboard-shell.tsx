'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { type AuthUserSummary, authFetch } from '@/features/auth/services/auth.service';

export function DashboardShell({
  title,
  allowedRoles,
  children,
}: {
  title: string;
  allowedRoles?: string[];
  children: (user: AuthUserSummary) => ReactNode;
}) {
  const router = useRouter();
  const [user, setUser] = useState<AuthUserSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void authFetch<AuthUserSummary>('me')
      .then((me) => {
        if (!active) return;
        if (allowedRoles && !allowedRoles.some((r) => me.roles.includes(r))) {
          router.replace(me.dashboardRoute || '/auth/login');
          return;
        }
        setUser(me);
      })
      .catch(() => {
        if (!active) return;
        setError('Session expired. Redirecting to login…');
        router.replace('/auth/login');
      });
    return () => {
      active = false;
    };
  }, [allowedRoles, router]);

  const handleLogout = async () => {
    try {
      await authFetch('logout', { method: 'POST' });
    } finally {
      router.replace('/auth/login');
    }
  };

  if (error) {
    return <main className="mx-auto max-w-2xl px-6 py-16 text-sm text-[#6f6764]">{error}</main>;
  }

  if (!user) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-16">
        <div className="h-8 w-48 animate-pulse bg-[#ece8e6]" />
        <div className="mt-6 h-40 animate-pulse bg-[#f5f3f2]" />
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-[#f7f5f4] text-[#140a08]">
      <header className="border-b border-[#e5e0de] bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-6">
            <Link href={user.dashboardRoute} className="font-serif text-lg font-semibold">
              bitspark.
            </Link>
            <nav className="flex flex-wrap items-center gap-4 text-xs text-[#6f6764]">
              <Link href={user.dashboardRoute} className="hover:text-[#140a08]">
                Dashboard
              </Link>
              <Link href="/account/security" className="hover:text-[#140a08]">
                Security
              </Link>
              <Link href="/account/security/sessions" className="hover:text-[#140a08]">
                Sessions
              </Link>
              <Link href="/account/security/login-history" className="hover:text-[#140a08]">
                Login History
              </Link>
            </nav>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="text-[#6f6764]">{user.email}</span>
            <button
              type="button"
              onClick={handleLogout}
              className="border border-[#d8d2cf] px-3 py-1.5 font-medium text-[#140a08] transition hover:border-[#140a08]"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-10">
        <h1 className="font-serif text-3xl font-medium tracking-tight">{title}</h1>
        <div className="mt-6">{children(user)}</div>
      </main>
    </div>
  );
}
