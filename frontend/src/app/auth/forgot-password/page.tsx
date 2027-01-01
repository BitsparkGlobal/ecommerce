'use client';

import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import {
  AuthAlert,
  AuthHeading,
  AuthInput,
  AuthPrimaryButton,
} from '@/features/auth/components/auth-ui';
import { authFetch } from '@/features/auth/services/auth.service';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      const res = await authFetch('password/forgot', { method: 'POST', body: { email } });
      setMessage(
        res.message || 'If an eligible account exists for this email, a reset link has been sent.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reset link.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <AuthHeading
        title="Forgot Password"
        subtitle="Enter your email address and we will send a single-use reset link."
      />
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <AuthAlert type="error">{error}</AuthAlert>}
        {message && <AuthAlert type="success">{message}</AuthAlert>}

        <AuthInput
          id="forgot-email"
          type="email"
          label="Email"
          placeholder="Email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />

        <AuthPrimaryButton type="submit" loading={loading}>
          Send Reset Link
        </AuthPrimaryButton>
      </form>
      <p className="mt-8 text-center text-xs text-[#6f6764]">
        Remember your password?{' '}
        <Link
          href="/auth/login"
          className="font-semibold text-[#140a08] underline underline-offset-4"
        >
          Login
        </Link>
      </p>
    </div>
  );
}
