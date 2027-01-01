'use client';

import { useEffect, useState } from 'react';
import { DashboardShell } from '@/features/auth/components/dashboard-shell';
import { authFetch } from '@/features/auth/services/auth.service';

interface HistoryEvent {
  id: string;
  eventType: string;
  result: string;
  riskLevel: string;
  ipMasked: string | null;
  createdAt: string;
}

export default function LoginHistoryPage() {
  const [events, setEvents] = useState<HistoryEvent[]>([]);

  useEffect(() => {
    void authFetch<HistoryEvent[]>('login-history')
      .then(setEvents)
      .catch(() => undefined);
  }, []);

  return (
    <DashboardShell title="Login History & Security Timeline">
      {() => (
        <section className="overflow-x-auto border border-[#e5e0de] bg-white p-6">
          {events.length === 0 ? (
            <p className="text-xs text-[#6f6764]">No security events recorded yet.</p>
          ) : (
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#e5e0de] text-[#6f6764]">
                  <th className="py-2 pr-4 font-medium">Event</th>
                  <th className="py-2 pr-4 font-medium">Result</th>
                  <th className="py-2 pr-4 font-medium">Risk</th>
                  <th className="py-2 pr-4 font-medium">IP</th>
                  <th className="py-2 font-medium">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ebe7e5]">
                {events.map((ev) => (
                  <tr key={ev.id}>
                    <td className="py-2.5 pr-4 font-mono">{ev.eventType}</td>
                    <td className="py-2.5 pr-4">{ev.result}</td>
                    <td className="py-2.5 pr-4">{ev.riskLevel}</td>
                    <td className="py-2.5 pr-4">{ev.ipMasked || 'unknown'}</td>
                    <td className="py-2.5">{new Date(ev.createdAt).toUTCString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </DashboardShell>
  );
}
