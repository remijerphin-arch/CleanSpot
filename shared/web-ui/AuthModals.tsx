'use client';

import React, { useState } from 'react';
import type { RoleKey } from '../constants/report-lifecycle.ts';
import type { Profile, SupportedLocale } from '../types/domain.ts';
import { apiFetch } from './client-helpers.ts';
import { LockIcon, MailIcon } from './Icons.tsx';

export function UserAuthModal({
  initialEmail = '',
  onClose,
  onAuthenticated,
  onToast,
}: {
  initialEmail?: string;
  onClose: () => void;
  onAuthenticated: (token: string, profile: Profile, needsOnboarding: boolean) => void;
  onToast: (msg: string) => void;
}) {
  const [mode, setMode] = useState<'otp' | 'password' | 'reset'>('otp');
  const [email, setEmail] = useState(initialEmail);
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function signInWithGoogle() {
    const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim();
    if (!clientId) {
      setStatusNotice('Google Sign-In is not configured yet. Add NEXT_PUBLIC_GOOGLE_CLIENT_ID and GOOGLE_CLIENT_ID.');
      return;
    }

    setBusy(true);
    setStatusNotice(null);
    try {
      await new Promise<void>((resolve, reject) => {
        const existing = document.querySelector<HTMLScriptElement>('script[data-cleanspot-google-signin]');
        if (existing) {
          resolve();
          return;
        }
        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
        script.dataset.cleanspotGoogleSignin = 'true';
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('Could not load Google Sign-In.'));
        document.head.appendChild(script);
      });

      const google = (window as typeof window & {
        google?: {
          accounts?: {
            id?: {
              initialize: (config: { client_id: string; callback: (response: { credential: string }) => void }) => void;
              prompt: () => void;
            };
          };
        };
      }).google;
      if (!google?.accounts?.id) throw new Error('Google Sign-In could not start.');

      google.accounts.id.initialize({
        client_id: clientId,
        callback: async (response) => {
          setBusy(true);
          setStatusNotice(null);
          try {
            const res = await apiFetch<{ accessToken: string; profile: Profile; needsOnboarding: boolean }>(
              '/api/v1/auth/google',
              { method: 'POST', body: { credential: response.credential } },
            );
            if (!res.ok || !res.data) {
              setStatusNotice(res.error?.message ?? 'Google sign-in failed.');
              return;
            }
            onToast(res.data.needsOnboarding ? 'Google verified! Complete your profile.' : `Welcome back, ${res.data.profile.displayName}!`);
            onAuthenticated(res.data.accessToken, res.data.profile, res.data.needsOnboarding);
          } finally {
            setBusy(false);
          }
        },
      });
      google.accounts.id.prompt();
    } catch (error) {
      setStatusNotice(error instanceof Error ? error.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  async function requestOtp(purpose: 'otp' | 'reset') {
    setBusy(true);
    setStatusNotice(null);
    try {
      const endpoint = purpose === 'reset' ? '/api/v1/auth/password/reset-request' : '/api/v1/auth/otp/request';
      const res = await apiFetch<{ delivered: boolean; message: string; deliveryWarning?: string }>(
        endpoint,
        { method: 'POST', body: { email } },
      );
      if (!res.ok || !res.data) {
        setStatusNotice(res.error?.message ?? 'Could not send OTP.');
        return;
      }
      setOtpSent(true);
      setStatusNotice(
        res.data.delivered
          ? res.data.message
          : `${res.data.message} ${res.data.deliveryWarning ?? ''}`,
      );
    } finally {
      setBusy(false);
    }
  }

  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setStatusNotice(null);
    try {
      const res = await apiFetch<{ accessToken: string; profile: Profile; needsOnboarding: boolean }>(
        '/api/v1/auth/otp/verify',
        { method: 'POST', body: { email, otp } },
      );
      if (!res.ok || !res.data) {
        setStatusNotice(res.error?.message ?? 'OTP verification failed.');
        return;
      }
      onToast(
        res.data.needsOnboarding
          ? 'Email verified! Complete your profile details.'
          : `Welcome back, ${res.data.profile.displayName}!`,
      );
      onAuthenticated(res.data.accessToken, res.data.profile, res.data.needsOnboarding);
    } finally {
      setBusy(false);
    }
  }

  async function loginWithPassword(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setStatusNotice(null);
    try {
      const res = await apiFetch<{ accessToken: string; profile: Profile }>(
        '/api/v1/auth/login-password',
        { method: 'POST', body: { email, password } },
      );
      if (!res.ok || !res.data) {
        setStatusNotice(res.error?.message ?? 'Invalid credentials.');
        return;
      }
      onToast(`Signed in as ${res.data.profile.displayName}`);
      onAuthenticated(res.data.accessToken, res.data.profile, !res.data.profile.onboardingComplete);
    } finally {
      setBusy(false);
    }
  }

  async function confirmReset(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setStatusNotice(null);
    try {
      const res = await apiFetch('/api/v1/auth/password/reset-confirm', {
        method: 'POST',
        body: { email, otp, newPassword },
      });
      if (!res.ok) {
        setStatusNotice(res.error?.message ?? 'Password reset failed.');
        return;
      }
      onToast('Password updated! You can now sign in with your new password.');
      setMode('password');
      setOtp('');
      setNewPassword('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="cs-modal-backdrop" role="dialog" aria-modal="true" aria-label="User Login">
      <div className="cs-modal">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div>
            <div className="cs-display" style={{ fontSize: '1.85rem' }}>
              USER <span className="cs-highlight-wrap">ACCESS</span>
            </div>
            <p style={{ margin: '6px 0 0', fontSize: '0.84rem', color: 'rgba(23,30,25,0.68)' }}>
              Sign in first with Google or Email OTP. You can set a password after login.
            </p>
          </div>
          <button type="button" className="cs-btn cs-btn-outline cs-btn-sm" onClick={onClose}>
            Close
          </button>
        </div>

        <button
          type="button"
          className="cs-btn cs-btn-outline"
          onClick={() => void signInWithGoogle()}
          disabled={busy}
          style={{ width: '100%', justifyContent: 'center', marginBottom: 10, fontWeight: 800 }}
        >
          <span style={{ display: 'inline-flex', width: 20, height: 20, borderRadius: '50%', background: '#ffffff', border: '1px solid rgba(23,30,25,0.14)', alignItems: 'center', justifyContent: 'center', color: '#4285f4', fontWeight: 900 }}>G</span>
          Continue with Google
        </button>

        <div style={{ display: 'flex', gap: 6, marginBottom: 18 }}>
          <button
            type="button"
            className={`cs-btn cs-btn-sm ${mode === 'otp' ? 'cs-btn-primary' : 'cs-btn-outline'}`}
            onClick={() => {
              setMode('otp');
              setStatusNotice(null);
            }}
          >
            <MailIcon size={14} /> Email OTP
          </button>
          <button
            type="button"
            className={`cs-btn cs-btn-sm ${mode === 'password' ? 'cs-btn-primary' : 'cs-btn-outline'}`}
            onClick={() => {
              setMode('password');
              setStatusNotice(null);
            }}
          >
            <LockIcon size={14} /> Password
          </button>
          <button
            type="button"
            className={`cs-btn cs-btn-sm ${mode === 'reset' ? 'cs-btn-primary' : 'cs-btn-outline'}`}
            onClick={() => {
              setMode('reset');
              setOtpSent(false);
              setStatusNotice(null);
            }}
          >
            Reset Password
          </button>
        </div>

        {statusNotice && (
          <div className="cs-alert cs-alert-warn" style={{ marginBottom: 14 }}>
            {statusNotice}
          </div>
        )}

        {mode === 'otp' && (
          <form onSubmit={(e) => void verifyOtp(e)} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="cs-field">
              <label className="cs-label">Email Address</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="email"
                  className="cs-input"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="cs-btn cs-btn-accent"
                  disabled={busy || !email}
                  onClick={() => void requestOtp('otp')}
                >
                  {otpSent ? 'Resend' : 'Send OTP'}
                </button>
              </div>
            </div>

            {otpSent && (
              <>
                <div className="cs-field">
                  <label className="cs-label">6-Digit Email OTP</label>
                  <input
                    className="cs-input cs-mono"
                    placeholder="123456"
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    required
                  />
                </div>
                <button type="submit" className="cs-btn cs-btn-yellow-anton" disabled={busy}>
                  {busy ? 'Verifying…' : 'Verify OTP & Enter'}
                </button>
              </>
            )}
          </form>
        )}

        {mode === 'password' && (
          <form onSubmit={(e) => void loginWithPassword(e)} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="cs-field">
              <label className="cs-label">Email Address</label>
              <input
                type="email"
                className="cs-input"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="cs-field">
              <label className="cs-label">Password</label>
              <input
                type="password"
                className="cs-input"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="cs-btn cs-btn-yellow-anton" disabled={busy}>
              {busy ? 'Signing in…' : 'Login'}
            </button>
          </form>
        )}

        {mode === 'reset' && (
          <form onSubmit={(e) => void confirmReset(e)} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="cs-field">
              <label className="cs-label">Registered Email</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="email"
                  className="cs-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="cs-btn cs-btn-accent"
                  disabled={busy || !email}
                  onClick={() => void requestOtp('reset')}
                >
                  Send Reset OTP
                </button>
              </div>
            </div>
            {otpSent && (
              <>
                <div className="cs-field">
                  <label className="cs-label">6-Digit OTP</label>
                  <input className="cs-input cs-mono" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value)} required />
                </div>
                <div className="cs-field">
                  <label className="cs-label">New Password (min 6 chars)</label>
                  <input type="password" className="cs-input" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
                </div>
                <button type="submit" className="cs-btn cs-btn-yellow-anton" disabled={busy}>
                  Update Password
                </button>
              </>
            )}
          </form>
        )}
      </div>
    </div>
  );
}

export function UserOnboardingModal({
  profile,
  token,
  onCompleted,
  onToast,
}: {
  profile: Profile;
  token: string;
  onCompleted: (token: string, updated: Profile) => void;
  onToast: (msg: string) => void;
}) {
  const [fullName, setFullName] = useState(profile.fullName || '');
  const [password, setPassword] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState(profile.dateOfBirth || '');
  const [address, setAddress] = useState(profile.address || '');
  const [phone, setPhone] = useState(profile.phone || '');
  const [primaryRole, setPrimaryRole] = useState<RoleKey>(profile.primaryRole || 'citizen');
  const [preferredLocale, setPreferredLocale] = useState<SupportedLocale>(profile.preferredLocale || 'en');
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submitProfile(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrMsg(null);
    try {
      const res = await apiFetch<{ profile: Profile; accessToken: string }>('/api/v1/auth/profile/setup', {
        method: 'POST',
        token,
        body: {
          fullName,
          password,
          dateOfBirth,
          address,
          phone: phone || null,
          primaryRole,
          preferredLocale,
        },
      });
      if (!res.ok || !res.data) {
        setErrMsg(res.error?.message ?? 'Failed to save profile.');
        return;
      }
      onToast('Profile completed! Welcome to CleanSpot.');
      onCompleted(res.data.accessToken, res.data.profile);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="cs-modal-backdrop" role="dialog" aria-modal="true" aria-label="Complete Profile Setup">
      <div className="cs-modal" style={{ maxWidth: 580 }}>
        <div className="cs-display" style={{ fontSize: '1.85rem', marginBottom: 6 }}>
          COMPLETE YOUR <span className="cs-highlight-wrap">PROFILE</span>
        </div>
        <p style={{ margin: '0 0 16px', fontSize: '0.86rem', color: 'rgba(23,30,25,0.72)' }}>
          Verified account: <strong>{profile.email}</strong>. Complete your profile now. Password setup is optional.
        </p>

        {errMsg && <div className="cs-alert cs-alert-danger" style={{ marginBottom: 14 }}>{errMsg}</div>}

        <form onSubmit={(e) => void submitProfile(e)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="cs-grid-2">
            <div className="cs-field">
              <label className="cs-label">Full Name</label>
              <input className="cs-input" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your full name" required />
            </div>
            <div className="cs-field">
              <label className="cs-label">Create Password (optional)</label>
              <input type="password" className="cs-input" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Min 6 characters" />
            </div>
          </div>

          <div className="cs-grid-2">
            <div className="cs-field">
              <label className="cs-label">Date of Birth</label>
              <input type="date" className="cs-input" value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} required />
            </div>
            <div className="cs-field">
              <label className="cs-label">Phone Number</label>
              <input className="cs-input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 ..." />
            </div>
          </div>

          <div className="cs-field">
            <label className="cs-label">Full Address</label>
            <input className="cs-input" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street, Ward, City, PIN" required />
          </div>

          <div className="cs-grid-2">
            <div className="cs-field">
              <label className="cs-label">Account Role</label>
              <select className="cs-select" value={primaryRole} onChange={(e) => setPrimaryRole(e.target.value as RoleKey)}>
                <option value="citizen">Citizen (Report & Track)</option>
                <option value="volunteer">Volunteer (Claim & Clean)</option>
                <option value="ngo_coordinator">NGO Coordinator</option>
                <option value="authority_officer">Municipal Authority Officer</option>
                <option value="sponsor_manager">CSR Sponsor</option>
              </select>
            </div>
            <div className="cs-field">
              <label className="cs-label">Preferred Language</label>
              <select className="cs-select" value={preferredLocale} onChange={(e) => setPreferredLocale(e.target.value as SupportedLocale)}>
                <option value="en">English</option>
                <option value="kn">ಕನ್ನಡ</option>
                <option value="hi">हिन्दी</option>
                <option value="ta">தமிழ்</option>
                <option value="te">తెలుగు</option>
                <option value="ml">മലയാളം</option>
              </select>
            </div>
          </div>

          <button type="submit" className="cs-btn cs-btn-yellow-anton" disabled={busy} style={{ marginTop: 6 }}>
            {busy ? 'Saving Profile…' : 'Save & Activate Account'}
          </button>
        </form>
      </div>
    </div>
  );
}

export function AdminAuthPanel({
  onAuthenticated,
  onToast,
  onClose,
}: {
  onAuthenticated: (token: string, profile: Profile) => void;
  onToast: (msg: string) => void;
  onClose?: () => void;
}) {
  const [mode, setMode] = useState<'login' | 'reset'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [otpRequested, setOtpRequested] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleAdminLogin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ accessToken: string; profile: Profile }>('/api/v1/auth/admin/login', {
        method: 'POST',
        body: { username, password },
      });
      if (!res.ok || !res.data) {
        setNotice(res.error?.message ?? 'Invalid admin credentials.');
        return;
      }
      onToast('Admin Command authenticated.');
      onAuthenticated(res.data.accessToken, res.data.profile);
    } finally {
      setBusy(false);
    }
  }

  async function requestAdminReset() {
    setBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ targetEmail: string; delivered: boolean; message: string; deliveryWarning?: string }>(
        '/api/v1/auth/admin/reset-request',
        { method: 'POST', body: {} },
      );
      if (!res.ok || !res.data) {
        setNotice(res.error?.message ?? 'Could not request reset OTP.');
        return;
      }
      setOtpRequested(true);
      setNotice(
        res.data.delivered
          ? res.data.message
          : `${res.data.message} ${res.data.deliveryWarning ?? ''}`,
      );
    } finally {
      setBusy(false);
    }
  }

  async function confirmAdminReset(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch('/api/v1/auth/admin/reset-confirm', {
        method: 'POST',
        body: { otp, newPassword },
      });
      if (!res.ok) {
        setNotice(res.error?.message ?? 'Admin password reset failed.');
        return;
      }
      onToast('Admin password updated! Sign in with your new password.');
      setMode('login');
      setOtp('');
      setNewPassword('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="cs-card-dark"
      style={{
        maxWidth: 480,
        width: '100%',
        margin: '0 auto',
        border: '2px solid #ffe17c',
        boxShadow: '0 24px 60px rgba(0,0,0,0.35)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
        <div>
          <span className="cs-badge cs-badge-yellow" style={{ marginBottom: 10 }}>
            <LockIcon size={12} /> Dedicated Admin Gate
          </span>
          <div className="cs-display" style={{ fontSize: '2.2rem', color: '#ffffff' }}>
            ADMIN COMMAND
          </div>
          <p style={{ margin: '6px 0 0', fontSize: '0.84rem', color: '#b7c6c2' }}>
            Separated authentication for CleanSpot platform administration & verification audits.
          </p>
        </div>
        {onClose && (
          <button type="button" className="cs-btn cs-btn-outline cs-btn-sm" onClick={onClose}>
            Close
          </button>
        )}
      </div>

      {notice && (
        <div className="cs-alert cs-alert-warn" style={{ marginBottom: 14 }}>
          {notice}
        </div>
      )}

      {mode === 'login' ? (
        <form onSubmit={(e) => void handleAdminLogin(e)} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="cs-field">
            <label className="cs-label" style={{ color: '#b7c6c2' }}>Admin Name</label>
            <input
              className="cs-input"
              placeholder="Enter admin name"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </div>
          <div className="cs-field">
            <label className="cs-label" style={{ color: '#b7c6c2' }}>Admin Password</label>
            <input
              type="password"
              className="cs-input"
              placeholder="Enter admin password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          <button type="submit" className="cs-btn cs-btn-yellow-anton" disabled={busy}>
            {busy ? 'Authenticating…' : 'Enter Admin Console'}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('reset');
              setNotice(null);
            }}
            style={{
              background: 'none',
              border: 0,
              color: '#ffe17c',
              cursor: 'pointer',
              fontSize: '0.82rem',
              fontWeight: 600,
              textAlign: 'left',
              padding: 0,
            }}
          >
            Forgot password? Reset OTP sends strictly to remijerphin@gmail.com →
          </button>
        </form>
      ) : (
        <form onSubmit={(e) => void confirmAdminReset(e)} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="cs-alert cs-alert-info">
            Security policy: Admin reset OTP can ONLY be dispatched to{' '}
            <strong className="cs-mono">remijerphin@gmail.com</strong>.
          </div>
          <button
            type="button"
            className="cs-btn cs-btn-accent"
            disabled={busy}
            onClick={() => void requestAdminReset()}
          >
            {otpRequested ? 'Resend OTP to remijerphin@gmail.com' : 'Send Reset OTP to remijerphin@gmail.com'}
          </button>
          {otpRequested && (
            <>
              <div className="cs-field">
                <label className="cs-label" style={{ color: '#b7c6c2' }}>6-Digit OTP</label>
                <input className="cs-input cs-mono" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value)} required />
              </div>
              <div className="cs-field">
                <label className="cs-label" style={{ color: '#b7c6c2' }}>New Admin Password</label>
                <input type="password" className="cs-input" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
              </div>
              <button type="submit" className="cs-btn cs-btn-yellow-anton" disabled={busy}>
                Confirm Admin Password Reset
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setMode('login')}
            style={{ background: 'none', border: 0, color: '#b7c6c2', cursor: 'pointer', fontSize: '0.82rem', textAlign: 'left', padding: 0 }}
          >
            ← Back to Admin Login
          </button>
        </form>
      )}
    </div>
  );
}
