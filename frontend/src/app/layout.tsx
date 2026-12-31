import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { QueryProvider } from '@/components/shared/query-provider';
import '@/styles/globals.css';

export const metadata: Metadata = {
  title: 'Platform Status | Bitspark Global',
  description:
    'Infrastructure connectivity verification for Bitspark Global AI E-Commerce Platform.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[var(--surface)] text-[var(--ink)]">
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}
