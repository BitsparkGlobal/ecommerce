'use client';

import { startAuthentication } from '@simplewebauthn/browser';
import { KeyRound } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, Suspense, useState } from 'react';
import {
  AuthAlert,
  AuthHeading,
  AuthInput,
  AuthPrimaryButton,
  AuthSecondaryButton,
  PasswordInput,
} from '@/features/auth/components/auth-ui';
import { authFetch } from '@/features/auth/services/auth.service';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const navigateNext = (redirectTo?: string) => {
    const requested = searchParams.get('next');
    if (requested && requested.startsWith('/') && !requested.startsWith('//')) {
      router.push(requested);
      return;
    }
    router.push(redirectTo || '/user/dashboard');
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await authFetch('login', {
        method: 'POST',
        body: { email, password },
      });

      if (result.nextStep === 'EMAIL_VERIFICATION_REQUIRED' && result.challengeId) {
        router.push(
          `/auth/verify-email?challenge=${encodeURIComponent(result.challengeId)}&email=${encodeURIComponent(email)}`,
        );
        return;
      }
      if (result.nextStep === 'MFA_VERIFICATION_REQUIRED' && result.challengeId) {
        router.push(`/auth/verify-2fa?challenge=${encodeURIComponent(result.challengeId)}`);
        return;
      }
      if (result.nextStep === 'DEVICE_VERIFICATION_REQUIRED' && result.challengeId) {
        router.push(`/auth/verify-device?challenge=${encodeURIComponent(result.challengeId)}`);
        return;
      }
      if (result.nextStep === 'MFA_SETUP_REQUIRED') {
        router.push('/auth/setup-2fa');
        return;
      }
      if (result.nextStep === 'TEMPORARILY_LOCKED') {
        setError(result.message || 'Your account is temporarily locked.');
        return;
      }
      if (result.nextStep === 'AUTHENTICATED') {
        navigateNext(result.redirectTo);
        return;
      }
      setError(result.message || 'Unable to complete sign-in.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handlePasskeyLogin = async () => {
    setError(null);
    setLoading(true);
    try {
      const { challengeId, options } = await authFetch<{
        challengeId: string;
        options: Parameters<typeof startAuthentication>[0]['optionsJSON'];
      }>('passkeys/authentication/options', {
        method: 'POST',
        body: email ? { email } : {},
      });
      const response = await startAuthentication({ optionsJSON: options });
      const result = await authFetch('passkeys/authentication/verify', {
        method: 'POST',
        body: { challengeId, response },
      });
      if (result.nextStep === 'AUTHENTICATED') {
        navigateNext(result.redirectTo);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Passkey authentication cancelled or failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <AuthHeading title="Login" />

      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <AuthAlert type="error">{error}</AuthAlert>}

        <AuthInput
          id="login-email"
          type="email"
          label="Email"
          placeholder="Email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />

        <PasswordInput
          id="login-password"
          label="Password"
          placeholder="Password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />

        <div className="flex justify-end">
          <Link
            href="/auth/forgot-password"
            className="text-xs font-medium text-[#140a08] underline underline-offset-4 transition hover:opacity-75"
          >
            Forgot Password?
          </Link>
        </div>

        <AuthPrimaryButton type="submit" loading={loading}>
          Login
        </AuthPrimaryButton>
      </form>

      <div className="my-6 text-center text-xs text-[#8a8380]">or continue with</div>

      <AuthSecondaryButton type="button" disabled={loading} onClick={handlePasskeyLogin}>
        <KeyRound className="h-4 w-4" />
        Login with Passkey
      </AuthSecondaryButton>

      <p className="mt-8 text-center text-xs text-[#6f6764]">
        Doesn&apos;t have an account?{' '}
        <Link
          href="/auth/register"
          className="font-semibold text-[#140a08] underline underline-offset-4"
        >
          Sign Up
        </Link>
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
