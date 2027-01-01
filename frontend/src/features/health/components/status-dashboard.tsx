'use client';

import { useQuery } from '@tanstack/react-query';
import { publicConfig } from '@/config/env';
import { fetchBackendHealth, fetchDatabaseHealth } from '@/features/health/services/health.service';

type CheckState = 'checking' | 'healthy' | 'unavailable';

function resolveCheckState(isFetching: boolean, status?: 'ok' | 'error'): CheckState {
  if (isFetching) {
    return 'checking';
  }
  return status === 'ok' ? 'healthy' : 'unavailable';
}

function StatusBadge({ state, label }: { state: CheckState; label: string }) {
  const styles: Record<CheckState, string> = {
    checking: 'bg-slate-100 text-slate-700 border-slate-200',
    healthy: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    unavailable: 'bg-red-50 text-red-800 border-red-200',
  };

  return (
    <span
      role="status"
      data-state={state}
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${styles[state]}`}
    >
      <span
        className={`h-2 w-2 rounded-full ${
          state === 'healthy'
            ? 'bg-emerald-600'
            : state === 'unavailable'
              ? 'bg-red-600'
              : 'animate-pulse bg-slate-400'
        }`}
      />
      {label}
    </span>
  );
}

function StatusRow({
  title,
  description,
  state,
  label,
}: {
  title: string;
  description: string;
  state: CheckState;
  label: string;
}) {
  return (
    <div className="flex flex-col gap-3 border-t border-[var(--border)] py-5 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="text-sm font-semibold text-[var(--ink)]">{title}</h2>
        <p className="mt-0.5 text-xs text-[var(--muted)]">{description}</p>
      </div>
      <StatusBadge state={state} label={label} />
    </div>
  );
}

export function StatusDashboard() {
  const backendQuery = useQuery({
    queryKey: ['health', 'backend'],
    queryFn: ({ signal }) => fetchBackendHealth(signal),
    retry: 1,
  });

  const databaseQuery = useQuery({
    queryKey: ['health', 'database'],
    queryFn: ({ signal }) => fetchDatabaseHealth(signal),
    retry: 0,
  });

  const isChecking = backendQuery.isFetching || databaseQuery.isFetching;
  const backendState = resolveCheckState(backendQuery.isFetching, backendQuery.data?.status);
  const databaseState = resolveCheckState(databaseQuery.isFetching, databaseQuery.data?.status);

  const overallState: CheckState = isChecking
    ? 'checking'
    : backendState === 'healthy' && databaseState === 'healthy'
      ? 'healthy'
      : 'unavailable';

  const overallLabel =
    overallState === 'checking'
      ? 'Checking services'
      : overallState === 'healthy'
        ? 'Operational'
        : 'Degraded';

  const handleRefresh = () => {
    void Promise.all([backendQuery.refetch(), databaseQuery.refetch()]);
  };

  const lastChecked = backendQuery.data?.timestamp ?? databaseQuery.data?.timestamp;

  return (
    <div className="w-full">
      <header className="mb-6 flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold tracking-tight text-[var(--ink)]">
            Bitspark Global <span className="font-normal text-[var(--muted)]">/ Commerce</span>
          </p>
          <p className="mt-0.5 text-xs text-[var(--muted)]" data-release={publicConfig.appRelease}>
            Infrastructure Release {publicConfig.appVersion}
            {publicConfig.appRelease !== 'unknown' ? ` (${publicConfig.appRelease})` : ''}
          </p>
        </div>
        <StatusBadge state={overallState} label={overallLabel} />
      </header>

      <section className="rounded-2xl border border-[var(--border)] bg-white p-6 shadow-sm sm:p-10">
        <p className="text-[11px] font-bold tracking-[0.18em] text-[var(--muted)] uppercase">
          Infrastructure Verification
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[var(--ink)] sm:text-4xl">
          Service status
        </h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Live connectivity checks across the web client, API service, and persistent data store.
        </p>

        <div className="mt-6">
          <StatusRow
            title="Frontend Application"
            description="Next.js web interface active in this browser session."
            state="healthy"
            label="Online"
          />
          <StatusRow
            title="Backend API"
            description="NestJS API health endpoint verification."
            state={backendState}
            label={
              backendState === 'checking'
                ? 'Checking'
                : backendState === 'healthy'
                  ? 'Connected'
                  : 'Unavailable'
            }
          />
          <StatusRow
            title="Database Availability"
            description="Persistent storage readiness verified through the API."
            state={databaseState}
            label={
              databaseState === 'checking'
                ? 'Checking'
                : databaseState === 'healthy'
                  ? 'Available'
                  : 'Unavailable'
            }
          />
        </div>

        {(backendState === 'unavailable' || databaseState === 'unavailable') && !isChecking && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            One or more services did not respond as healthy. Verify deployment status, HTTPS,
            allowed origins, and service configuration.
          </div>
        )}

        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            disabled={isChecking}
            onClick={handleRefresh}
            className="inline-flex items-center justify-center rounded-lg bg-[#102a26] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#19403a] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isChecking ? 'Checking…' : 'Refresh status'}
          </button>

          {lastChecked && (
            <p className="text-xs text-[var(--muted)]">
              Last checked:{' '}
              <time dateTime={lastChecked}>{new Date(lastChecked).toUTCString()}</time>
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
