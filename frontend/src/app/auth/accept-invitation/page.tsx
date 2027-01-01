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

function SetupForm({
  endpoint,
  title,
  subtitle,
}: {
  endpoint: string;
  title: string;
  subtitle: string;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [token] = useState(() => params.get('token') ?? '');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (params.get('token')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [params]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!token) {
      setError('Setup link is missing or expired.');
      return;
    }
    setLoading(true);
    try {
      const res = await authFetch(endpoint, {
        method: 'POST',
        body: { token, displayName, password },
      });
      router.push(res.redirectTo || '/auth/setup-2fa');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete account setup.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <AuthHeading title={title} subtitle={subtitle} />
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <AuthAlert type="error">{error}</AuthAlert>}

        <AuthInput
          id="setup-name"
          label="Full name"
          placeholder="Full name"
          autoComplete="name"
          required
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />

        <div className="space-y-2">
          <PasswordInput
            id="setup-password"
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
          Complete Setup
        </AuthPrimaryButton>
      </form>
    </div>
  );
}

export default function AcceptInvitationPage() {
  return (
    <Suspense fallback={null}>
      <SetupForm
        endpoint="invitations/accept"
        title="Accept Invitation"
        subtitle="Set up your Bitspark Global staff account. MFA enrollment follows immediately."
      />
    </Suspense>
  );
}
