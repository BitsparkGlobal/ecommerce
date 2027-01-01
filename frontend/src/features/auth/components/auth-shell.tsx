import Link from 'next/link';
import type { ReactNode } from 'react';
import { AuthVisualPanel } from './auth-visual-panel';

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen w-full grid-cols-1 bg-white lg:grid-cols-2">
      <div className="flex min-h-screen flex-col justify-between px-6 py-6 sm:px-12 lg:px-16">
        <header className="relative flex items-center justify-center">
          <Link
            href="/"
            className="absolute left-0 text-xs font-medium text-[#8a8380] transition hover:text-[#140a08]"
          >
            Back
          </Link>
          <Link href="/" className="font-serif text-lg font-semibold tracking-tight text-[#140a08]">
            bitspark.
          </Link>
        </header>

        <main className="mx-auto my-10 w-full max-w-[400px]">{children}</main>

        <footer className="text-center text-[11px] text-[#9b9491]">
          Protected by Bitspark Global Identity &amp; Access Management
        </footer>
      </div>

      <AuthVisualPanel />
    </div>
  );
}
