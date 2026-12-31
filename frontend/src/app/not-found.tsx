import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center px-4 py-12">
      <section className="rounded-2xl border border-[var(--border)] bg-white p-8 shadow-sm">
        <p className="text-xs font-semibold tracking-[0.18em] text-[var(--muted)] uppercase">
          404 Not Found
        </p>
        <h1 className="mt-2 text-2xl font-semibold text-[var(--ink)]">Page not found</h1>
        <p className="mt-3 text-sm text-[var(--muted)]">
          The requested page does not exist or has been moved.
        </p>
        <Link
          href="/"
          className="mt-6 inline-block rounded-lg bg-[#102a26] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#19403a]"
        >
          Return to status page
        </Link>
      </section>
    </main>
  );
}
