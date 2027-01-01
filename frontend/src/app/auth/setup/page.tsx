'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, Suspense, useEffect, useState } from 'react';
import {
  AuthAlert,
  AuthHeading,
  AuthInput,
  AuthPrimaryButton,
  PasswordInput,
  PasswordStrengthMeter,
} from '@/features/auth/components/auth-ui';
import { authFetch } from '@/features/auth/services/auth.service';

function OwnerSetupForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [token] = useState(() => params.get('token') ?? '');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (params.get('token')) {
      window.history.replaceState({}, '', '/auth/setup');
    }
  }, [params]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!token) {
      setError('Activation link is missing or expired.');
      return;
    }
    setLoading(true);
    try {
      const res = await authFetch('setup/complete', {
        method: 'POST',
        body: { token, displayName, password },
      });
      router.push(res.redirectTo || '/auth/setup-2fa');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to activate Owner account.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <AuthHeading
        title="Activate Owner"
        subtitle="Establish your Owner credentials. Mandatory 2FA setup follows."
      />
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <AuthAlert type="error">{error}</AuthAlert>}

        <AuthInput
          id="owner-name"
          label="Full name"
          placeholder="Full name"
          required
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />

        <div className="space-y-2">
          <PasswordInput
            id="owner-password"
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
          Activate Account
        </AuthPrimaryButton>
      </form>
    </div>
  );
}

export default function OwnerSetupPage() {
  return (
    <Suspense fallback={null}>
      <OwnerSetupForm />
    </Suspense>
  );
}
