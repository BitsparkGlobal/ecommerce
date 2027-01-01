'use client';

import { startRegistration } from '@simplewebauthn/browser';
import Link from 'next/link';
import { type FormEvent, useEffect, useState } from 'react';
import {
  AuthAlert,
  AuthInput,
  AuthPrimaryButton,
  AuthSecondaryButton,
  PasswordInput,
} from '@/features/auth/components/auth-ui';
import { DashboardShell } from '@/features/auth/components/dashboard-shell';
import { authFetch } from '@/features/auth/services/auth.service';

interface PasskeyItem {
  id: string;
  name: string;
  deviceType: string | null;
  createdAt: string;
}

export default function AccountSecurityPage() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passkeys, setPasskeys] = useState<PasskeyItem[]>([]);
  const [guidanceQuery, setGuidanceQuery] = useState('');
  const [guidanceAnswer, setGuidanceAnswer] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );
  const [loading, setLoading] = useState(false);

  const loadPasskeys = () => {
    void authFetch<PasskeyItem[]>('passkeys')
      .then(setPasskeys)
      .catch(() => undefined);
  };

  useEffect(() => {
    loadPasskeys();
  }, []);

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setLoading(true);
    try {
      const res = await authFetch('password/change', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      setCurrentPassword('');
      setNewPassword('');
      setFeedback({ type: 'success', text: res.message || 'Password updated.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Password change failed.',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleAddPasskey = async () => {
    setFeedback(null);
    try {
      const { challengeId, options } = await authFetch<{
        challengeId: string;
        options: Parameters<typeof startRegistration>[0]['optionsJSON'];
      }>('passkeys/registration/options', { method: 'POST' });
      const response = await startRegistration({ optionsJSON: options });
      await authFetch('passkeys/registration/verify', {
        method: 'POST',
        body: { challengeId, response, name: 'Device Passkey' },
      });
      setFeedback({ type: 'success', text: 'Passkey registered successfully.' });
      loadPasskeys();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Passkey registration cancelled or failed.',
      });
    }
  };

  const handleRemovePasskey = async (id: string) => {
    setFeedback(null);
    try {
      await authFetch(`passkeys/${id}`, { method: 'DELETE' });
      setFeedback({ type: 'success', text: 'Passkey removed.' });
      loadPasskeys();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to remove passkey.',
      });
    }
  };

  const handleGuidance = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch<{ answer: string }>('guidance', {
        method: 'POST',
        body: { question: guidanceQuery },
      });
      setGuidanceAnswer(res.answer);
    } catch {
      setGuidanceAnswer('Unable to retrieve security guidance right now.');
    }
  };

  return (
    <DashboardShell title="Account Security">
      {(user) => (
        <div className="space-y-6">
          {feedback && <AuthAlert type={feedback.type}>{feedback.text}</AuthAlert>}

          <div className="grid gap-6 md:grid-cols-2">
            <section className="border border-[#e5e0de] bg-white p-6">
              <h2 className="font-serif text-xl">Change Password</h2>
              <form onSubmit={handlePasswordChange} className="mt-4 space-y-3">
                <PasswordInput
                  id="sec-current-pwd"
                  label="Current password"
                  placeholder="Current password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
                <PasswordInput
                  id="sec-new-pwd"
                  label="New password"
                  placeholder="New password (15+ characters)"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
                <AuthPrimaryButton type="submit" loading={loading}>
                  Update Password
                </AuthPrimaryButton>
              </form>
            </section>

            <section className="space-y-4 border border-[#e5e0de] bg-white p-6">
              <div>
                <h2 className="font-serif text-xl">Two-Factor &amp; Passkeys</h2>
                <p className="mt-1 text-xs text-[#6f6764]">
                  Authenticator app: {user.hasMfaEnabled ? 'Enabled' : 'Not enabled'}
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link
                  href="/auth/setup-2fa"
                  className="bg-[#140a08] px-4 py-2 text-xs font-medium text-white"
                >
                  {user.hasMfaEnabled ? 'Reconfigure 2FA' : 'Enable 2FA'}
                </Link>
                <AuthSecondaryButton type="button" onClick={handleAddPasskey}>
                  Register Passkey
                </AuthSecondaryButton>
              </div>

              {passkeys.length > 0 && (
                <ul className="divide-y divide-[#ebe7e5] border-t border-[#ebe7e5] pt-2 text-xs">
                  {passkeys.map((pk) => (
                    <li key={pk.id} className="flex items-center justify-between py-2">
                      <span>
                        {pk.name} ({pk.deviceType || 'device'})
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleRemovePasskey(pk.id)}
                        className="text-red-700 underline"
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className="border border-[#e5e0de] bg-white p-6">
            <h2 className="font-serif text-xl">Bitspark Nexus Security Assistant</h2>
            <p className="mt-1 text-xs text-[#6f6764]">
              Ask about password resets, two-factor setup, passkeys, devices, or account lockouts.
            </p>
            <form onSubmit={handleGuidance} className="mt-4 flex flex-col gap-3 sm:flex-row">
              <AuthInput
                id="nexus-guidance"
                label="Security question"
                placeholder="e.g. How do I enable two-factor authentication?"
                value={guidanceQuery}
                onChange={(e) => setGuidanceQuery(e.target.value)}
              />
              <div className="sm:w-40">
                <AuthPrimaryButton type="submit">Ask</AuthPrimaryButton>
              </div>
            </form>
            {guidanceAnswer && (
              <p className="mt-3 bg-[#f7f5f4] p-3 text-xs leading-relaxed text-[#2b2625]">
                {guidanceAnswer}
              </p>
            )}
          </section>
        </div>
      )}
    </DashboardShell>
  );
}
