'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, Suspense, useEffect, useState } from 'react';
import {
  AuthAlert,
  AuthHeading,
  AuthPrimaryButton,
  PasswordInput,
  PasswordStrengthMeter,
} from '@/features/auth/components/auth-ui';
import { authFetch } from '@/features/auth/services/auth.service';

function ResetPasswordForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [token] = useState(() => params.get('token') ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (params.get('token')) {
      // Remove single-use token from the visible address bar immediately.
      window.history.replaceState({}, '', '/auth/reset-password');
    }
  }, [params]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!token) {
      setError('Reset link is missing or expired.');
      return;
    }
    setLoading(true);
    try {
      const res = await authFetch('password/reset', {
        method: 'POST',
        body: { token, newPassword: password },
      });
      setSuccess(res.message || 'Password updated. Please sign in.');
      window.setTimeout(() => router.push('/auth/login'), 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <AuthHeading
        title="Reset Password"
        subtitle="Choose a strong new passphrase (15+ characters)."
      />
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <AuthAlert type="error">{error}</AuthAlert>}
        {success && <AuthAlert type="success">{success}</AuthAlert>}

        <div className="space-y-2">
          <PasswordInput
            id="reset-password"
            label="New password"
            placeholder="New password (15+ characters)"
            autoComplete="new-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <PasswordStrengthMeter password={password} />
        </div>

        <AuthPrimaryButton type="submit" loading={loading}>
          Update Password
        </AuthPrimaryButton>
      </form>
      <p className="mt-8 text-center text-xs text-[#6f6764]">
        <Link href="/auth/login" className="underline underline-offset-4 hover:text-[#140a08]">
          Back to Login
        </Link>
      </p>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordForm />
    </Suspense>
  );
}
