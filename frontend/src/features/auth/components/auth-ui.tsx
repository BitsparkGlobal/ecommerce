'use client';

import { Eye, EyeOff } from 'lucide-react';
import { type InputHTMLAttributes, useState } from 'react';

export function AuthHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-8">
      <h1 className="font-serif text-[2rem] leading-tight font-medium tracking-tight text-[#140a08]">
        {title}
      </h1>
      {subtitle && <p className="mt-2 text-xs leading-relaxed text-[#6f6764]">{subtitle}</p>}
    </div>
  );
}

export function AuthInput({
  label,
  error,
  id,
  className = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string }) {
  return (
    <div className="w-full">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        aria-label={label}
        aria-invalid={Boolean(error)}
        className={`w-full bg-[#f7f7f7] px-4 py-3.5 text-sm text-[#140a08] placeholder-[#9b9491] outline-none ring-1 ring-transparent transition focus:bg-white focus:ring-[#140a08] ${className}`}
        {...props}
      />
      {error && <p className="mt-1.5 text-xs text-red-700">{error}</p>}
    </div>
  );
}

export function PasswordInput({
  label = 'Password',
  error,
  id,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label?: string; error?: string }) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="w-full">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          aria-label={label}
          aria-invalid={Boolean(error)}
          className="w-full bg-[#f7f7f7] px-4 py-3.5 pr-11 text-sm text-[#140a08] placeholder-[#9b9491] outline-none ring-1 ring-transparent transition focus:bg-white focus:ring-[#140a08]"
          {...props}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="absolute top-1/2 right-3.5 -translate-y-1/2 text-[#8a8380] transition hover:text-[#140a08]"
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      {error && <p className="mt-1.5 text-xs text-red-700">{error}</p>}
    </div>
  );
}

export function AuthPrimaryButton({
  loading,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }) {
  return (
    <button
      disabled={loading || props.disabled}
      className="w-full bg-[#140a08] px-4 py-3.5 text-sm font-medium text-white transition hover:bg-[#2a1915] disabled:cursor-not-allowed disabled:opacity-60"
      {...props}
    >
      {loading ? 'Please wait…' : children}
    </button>
  );
}

export function AuthSecondaryButton({
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className="flex w-full items-center justify-center gap-2 border border-[#e3dfdd] bg-white px-4 py-3 text-sm font-medium text-[#140a08] transition hover:border-[#140a08] disabled:cursor-not-allowed disabled:opacity-60"
      {...props}
    >
      {children}
    </button>
  );
}

export function AuthAlert({
  type = 'error',
  children,
}: {
  type?: 'error' | 'success' | 'info';
  children: React.ReactNode;
}) {
  const styles = {
    error: 'border-red-200 bg-red-50 text-red-800',
    success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    info: 'border-stone-200 bg-stone-50 text-stone-800',
  };
  return (
    <div role="alert" className={`border px-3.5 py-2.5 text-xs leading-relaxed ${styles[type]}`}>
      {children}
    </div>
  );
}

export function PasswordStrengthMeter({ password }: { password: string }) {
  if (!password) return null;
  const len = password.length;
  const score = len >= 20 ? 3 : len >= 15 ? 2 : len >= 8 ? 1 : 0;
  const label = ['Too short (min 15 characters)', 'Weak', 'Strong passphrase', 'Very strong'][
    score
  ];
  const color = ['bg-red-500', 'bg-amber-500', 'bg-emerald-600', 'bg-emerald-800'][score];

  return (
    <div className="space-y-1">
      <div className="h-1 w-full bg-[#ebe7e5]">
        <div
          className={`h-full transition-all ${color}`}
          style={{ width: `${((score + 1) / 4) * 100}%` }}
        />
      </div>
      <p className="text-[11px] text-[#6f6764]">{label}</p>
    </div>
  );
}
