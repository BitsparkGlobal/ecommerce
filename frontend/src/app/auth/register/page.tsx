'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import {
  AuthAlert,
  AuthHeading,
  AuthInput,
  AuthPrimaryButton,
  PasswordInput,
  PasswordStrengthMeter,
} from '@/features/auth/components/auth-ui';
import { authFetch } from '@/features/auth/services/auth.service';

export default function RegisterPage() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (password.length < 15) {
      setError('Password must be at least 15 characters long.');
      return;
    }
    setLoading(true);
    try {
      const result = await authFetch('register', {
        method: 'POST',
        body: { displayName, email, password },
      });
      if (result.challengeId) {
        router.push(
          `/auth/verify-email?challenge=${encodeURIComponent(result.challengeId)}&email=${encodeURIComponent(email)}`,
        );
        return;
      }
      router.push(`/auth/verify-email?email=${encodeURIComponent(email)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <AuthHeading
        title="Create Account"
        subtitle="Register your Bitspark Global shopper account."
      />

      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <AuthAlert type="error">{error}</AuthAlert>}

        <AuthInput
          id="register-name"
          type="text"
          label="Full name"
          placeholder="Full name"
          autoComplete="name"
          required
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />

        <AuthInput
          id="register-email"
          type="email"
          label="Email"
          placeholder="Email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />

        <div className="space-y-2">
          <PasswordInput
            id="register-password"
            label="Password"
            placeholder="Password (15+ characters)"
            autoComplete="new-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <PasswordStrengthMeter password={password} />
        </div>

        <AuthPrimaryButton type="submit" loading={loading}>
          Sign Up
        </AuthPrimaryButton>
      </form>

      <p className="mt-8 text-center text-xs text-[#6f6764]">
        Already have an account?{' '}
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
