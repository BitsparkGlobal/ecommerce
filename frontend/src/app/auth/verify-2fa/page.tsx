'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, Suspense, useState } from 'react';
import {
  AuthAlert,
  AuthHeading,
  AuthInput,
  AuthPrimaryButton,
} from '@/features/auth/components/auth-ui';
import { authFetch } from '@/features/auth/services/auth.service';

function Verify2FAForm() {
  const router = useRouter();
  const params = useSearchParams();
  const challengeId = params.get('challenge') ?? '';
  const [code, setCode] = useState('');
  const [isRecoveryCode, setIsRecoveryCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await authFetch('mfa/verify', {
        method: 'POST',
        body: { challengeId, code: code.trim(), isRecoveryCode },
      });
      if (res.nextStep === 'AUTHENTICATED') {
        router.push(res.redirectTo || '/user/dashboard');
        return;
      }
      setError('Unable to verify code.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <AuthHeading
        title="Two-Factor Check"
        subtitle={
          isRecoveryCode
            ? 'Enter one of your single-use recovery codes.'
            : 'Enter the 6-digit code from your authenticator application.'
        }
      />
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <AuthAlert type="error">{error}</AuthAlert>}

        <AuthInput
          id="mfa-code"
          label={isRecoveryCode ? 'Recovery code' : 'Authenticator code'}
          placeholder={isRecoveryCode ? 'XXXXX-XXXXX' : '6-digit code'}
          autoComplete="one-time-code"
          required
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => {
              setIsRecoveryCode((prev) => !prev);
              setCode('');
            }}
            className="text-xs font-medium text-[#140a08] underline underline-offset-4"
          >
            {isRecoveryCode ? 'Use authenticator app' : 'Use a recovery code'}
          </button>
        </div>

        <AuthPrimaryButton type="submit" loading={loading}>
          Verify &amp; Continue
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

export default function Verify2FAPage() {
  return (
    <Suspense fallback={null}>
      <Verify2FAForm />
    </Suspense>
  );
}
