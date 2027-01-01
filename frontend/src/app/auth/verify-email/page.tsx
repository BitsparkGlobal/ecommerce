'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, Suspense, useEffect, useState } from 'react';
import {
  AuthAlert,
  AuthHeading,
  AuthInput,
  AuthPrimaryButton,
  AuthSecondaryButton,
} from '@/features/auth/components/auth-ui';
import { authFetch } from '@/features/auth/services/auth.service';

function VerifyEmailForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [challengeId, setChallengeId] = useState(params.get('challenge') ?? '');
  const email = params.get('email') ?? '';
  const [otp, setOtp] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const result = await authFetch('email/verify', {
        method: 'POST',
        body: { challengeId, otp: otp.trim() },
      });
      if (result.nextStep === 'AUTHENTICATED') {
        router.push(result.redirectTo || '/user/dashboard');
        return;
      }
      setInfo(result.message || 'Verified.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (!email) return;
    setError(null);
    setInfo(null);
    try {
      const res = await authFetch('email/resend', { method: 'POST', body: { email } });
      if (res.challengeId) setChallengeId(res.challengeId);
      setInfo(res.message || 'A new code has been sent.');
      setCooldown(60);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resend code.');
    }
  };

  return (
    <div>
      <AuthHeading
        title="Verify Email"
        subtitle={
          email
            ? `Enter the 6-digit code sent to ${email}.`
            : 'Enter the 6-digit verification code from your email.'
        }
      />
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <AuthAlert type="error">{error}</AuthAlert>}
        {info && <AuthAlert type="success">{info}</AuthAlert>}

        <AuthInput
          id="verify-otp"
          label="Verification code"
          placeholder="6-digit code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          required
          value={otp}
          onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
        />

        <AuthPrimaryButton type="submit" loading={loading}>
          Verify Email
        </AuthPrimaryButton>
      </form>

      {email && (
        <div className="mt-4">
          <AuthSecondaryButton type="button" disabled={cooldown > 0} onClick={handleResend}>
            {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend verification code'}
          </AuthSecondaryButton>
        </div>
      )}

      <p className="mt-8 text-center text-xs text-[#6f6764]">
        <Link href="/auth/login" className="underline underline-offset-4 hover:text-[#140a08]">
          Back to Login
        </Link>
      </p>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={null}>
      <VerifyEmailForm />
    </Suspense>
  );
}
