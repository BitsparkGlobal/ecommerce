'use client';

import { useEffect, useState } from 'react';
import { AuthAlert, AuthSecondaryButton } from '@/features/auth/components/auth-ui';
import { DashboardShell } from '@/features/auth/components/dashboard-shell';
import { authFetch } from '@/features/auth/services/auth.service';

interface SessionRow {
  id: string;
  deviceName: string | null;
  ipMasked: string | null;
  lastActivityAt: string;
  isCurrent: boolean;
}

export default function SessionsPage() {
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const load = () => {
    void authFetch<SessionRow[]>('sessions')
      .then(setSessions)
      .catch(() => undefined);
  };

  useEffect(() => {
    load();
  }, []);

  const revoke = async (id: string) => {
    await authFetch(`sessions/${id}`, { method: 'DELETE' });
    setNotice('Session revoked.');
    load();
  };

  const revokeOthers = async () => {
    await authFetch('sessions/revoke-others', { method: 'POST' });
    setNotice('All other sessions signed out.');
    load();
  };

  return (
    <DashboardShell title="Active Sessions & Devices">
      {() => (
        <section className="space-y-4 border border-[#e5e0de] bg-white p-6">
          {notice && <AuthAlert type="success">{notice}</AuthAlert>}
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#6f6764]">{sessions.length} active session(s)</p>
            <div className="w-52">
              <AuthSecondaryButton type="button" onClick={revokeOthers}>
                Sign out other devices
              </AuthSecondaryButton>
            </div>
          </div>
          <ul className="divide-y divide-[#ebe7e5]">
            {sessions.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 py-4 text-xs"
              >
                <div>
                  <p className="font-medium text-[#140a08]">
                    {s.deviceName || 'Unknown device'}{' '}
                    {s.isCurrent && (
                      <span className="ml-2 bg-emerald-50 px-2 py-0.5 text-emerald-800">
                        Current
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-[#6f6764]">
                    IP: {s.ipMasked || 'unknown'} · Last active:{' '}
                    {new Date(s.lastActivityAt).toUTCString()}
                  </p>
                </div>
                {!s.isCurrent && (
                  <button
                    type="button"
                    onClick={() => void revoke(s.id)}
                    className="border border-[#d8d2cf] px-3 py-1.5 text-[#140a08] hover:border-red-700 hover:text-red-700"
                  >
                    Revoke
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </DashboardShell>
  );
}
