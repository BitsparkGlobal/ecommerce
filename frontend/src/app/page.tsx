import { StatusDashboard } from '@/features/health/components/status-dashboard';

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col justify-center px-4 py-12 sm:px-6">
      <StatusDashboard />
    </main>
  );
}
