'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import {
  AuthAlert,
  AuthHeading,
  AuthInput,
  AuthPrimaryButton,
  AuthSecondaryButton,
} from '@/features/auth/components/auth-ui';
import { authFetch } from '@/features/auth/services/auth.service';

export default function Setup2FAPage() {
  const router = useRouter();
  const [setupData, setSetupData] = useState<{ manualKey: string; qrCodeDataUrl: string } | null>(
    null,
  );
  const [code, setCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const startSetup = async () => {
    setError(null);
    setLoading(true);
    try {
      const data = await authFetch<{ manualKey: string; qrCodeDataUrl: string }>('mfa/setup', {
        method: 'POST',
      });
      setSetupData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initialize MFA setup.');
    } finally {
      setLoading(false);
    }
  };

  const confirmSetup = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await authFetch<{ recoveryCodes: string[] }>('mfa/confirm', {
        method: 'POST',
        body: { code: code.trim() },
      });
      setRecoveryCodes(res.recoveryCodes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid authenticator code.');
    } finally {
      setLoading(false);
    }
  };

  if (recoveryCodes) {
    return (
      <div>
        <AuthHeading
          title="Save Recovery Codes"
          subtitle="These single-use codes are displayed only once. Store them safely offline."
        />
        <div className="grid grid-cols-2 gap-2 border border-[#e3dfdd] bg-[#f7f7f7] p-4 font-mono text-xs text-[#140a08]">
          {recoveryCodes.map((c) => (
            <span key={c}>{c}</span>
          ))}
        </div>
        <div className="mt-4 space-y-2">
          <AuthSecondaryButton
            type="button"
            onClick={() => void navigator.clipboard.writeText(recoveryCodes.join('\n'))}
          >
            Copy Codes
          </AuthSecondaryButton>
          <AuthPrimaryButton type="button" onClick={() => router.push('/account/security')}>
            Continue to Account
          </AuthPrimaryButton>
        </div>
      </div>
    );
  }

  return (
    <div>
      <AuthHeading
        title="Enable 2FA"
        subtitle="Scan the QR code with Google Authenticator or Microsoft Authenticator."
      />
      {error && (
        <div className="mb-4">
          <AuthAlert type="error">{error}</AuthAlert>
        </div>
      )}

      {!setupData ? (
        <AuthPrimaryButton type="button" loading={loading} onClick={startSetup}>
          Generate Authenticator Key
        </AuthPrimaryButton>
      ) : (
        <form onSubmit={confirmSetup} className="space-y-4">
          <div className="flex justify-center border border-[#e3dfdd] bg-white p-4">
            <Image
              src={setupData.qrCodeDataUrl}
              alt="TOTP authenticator QR code"
              width={200}
              height={200}
              unoptimized
            />
          </div>
          <p className="break-all bg-[#f7f7f7] px-3 py-2 text-center font-mono text-xs text-[#140a08]">
            {setupData.manualKey}
          </p>
          <AuthInput
            id="totp-confirm-code"
            label="Authenticator code"
            placeholder="Enter 6-digit code"
            inputMode="numeric"
            maxLength={6}
            required
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />
          <AuthPrimaryButton type="submit" loading={loading}>
            Confirm &amp; Enable 2FA
          </AuthPrimaryButton>
        </form>
      )}
    </div>
  );
}
