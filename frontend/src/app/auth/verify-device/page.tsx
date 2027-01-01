'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, Suspense, useState } from 'react';
import {
  AuthAlert,
  AuthHeading,
  AuthInput,
  AuthPrimaryButton,
} from '@/features/auth/components/auth-ui';
import { authFetch } from '@/features/auth/services/auth.service';

function VerifyDeviceForm() {
  const router = useRouter();
  const params = useSearchParams();
  const challengeId = params.get('challenge') ?? '';
  const [otp, setOtp] = useState('');
  const [trustDevice, setTrustDevice] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await authFetch('devices/verify', {
        method: 'POST',
        body: { challengeId, otp: otp.trim(), trustDevice },
      });
      if (res.nextStep === 'AUTHENTICATED') {
        router.push(res.redirectTo || '/user/dashboard');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Device verification failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <AuthHeading
        title="Verify Device"
        subtitle="We sent a 6-digit verification code to confirm this new device."
      />
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <AuthAlert type="error">{error}</AuthAlert>}

        <AuthInput
          id="device-otp"
          label="Verification code"
          placeholder="6-digit code"
          inputMode="numeric"
          maxLength={6}
          required
          value={otp}
          onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
        />

        <label className="flex items-center gap-2 text-xs text-[#6f6764]">
          <input
            type="checkbox"
            checked={trustDevice}
            onChange={(e) => setTrustDevice(e.target.checked)}
          />
          Trust this device for 30 days
        </label>

        <AuthPrimaryButton type="submit" loading={loading}>
          Verify Device
        </AuthPrimaryButton>
      </form>
    </div>
  );
}

export default function VerifyDevicePage() {
  return (
    <Suspense fallback={null}>
      <VerifyDeviceForm />
    </Suspense>
  );
}
