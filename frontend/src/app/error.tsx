'use client';

import { useEffect } from 'react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      console.error('[bitspark-web] global_error_boundary', {
        message: error.message,
        digest: error.digest,
      });
    }
  }, [error]);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center px-4 py-12">
      <section className="rounded-2xl border border-red-200 bg-white p-8 shadow-sm">
        <p className="text-xs font-semibold tracking-[0.18em] text-red-700 uppercase">
          Application Error
        </p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-900">Something went wrong</h1>
        <p className="mt-3 text-sm text-slate-600">
          An unexpected error occurred while rendering this page. Please try again.
        </p>
        <button
          type="button"
          onClick={reset}
          className="mt-6 rounded-lg bg-[#102a26] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#19403a]"
        >
          Try again
        </button>
      </section>
    </main>
  );
}
