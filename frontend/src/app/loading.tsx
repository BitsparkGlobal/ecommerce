export default function Loading() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col justify-center px-4 py-12 sm:px-6">
      <div className="animate-pulse rounded-2xl border border-[var(--border)] bg-white p-8 shadow-sm">
        <div className="h-3 w-36 rounded bg-slate-200" />
        <div className="mt-4 h-9 w-56 rounded bg-slate-200" />
        <div className="mt-8 space-y-4">
          <div className="h-12 rounded-xl bg-slate-100" />
          <div className="h-12 rounded-xl bg-slate-100" />
          <div className="h-12 rounded-xl bg-slate-100" />
        </div>
      </div>
    </main>
  );
}
