import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { InMemoryCleanSpotRepository } from '../../backend/database/in-memory-repository.ts';
import { createCleanSpotHandler } from '../../backend/api/router.ts';
import {
  ADMIN_RESET_EMAIL,
  ADMIN_USERNAME,
  AuthService,
  HmacSessionTokenVerifier,
} from '../../backend/services/auth-service.ts';
import type { EmailMessage, EmailProvider } from '../../integrations/email-providers/email-adapter.ts';

class CapturingEmailProvider implements EmailProvider {
  readonly providerName = 'test-capture';
  public sent: EmailMessage[] = [];

  isConfigured(): boolean {
    return true;
  }

  async send(msg: EmailMessage) {
    this.sent.push(msg);
    return { delivered: true, provider: this.providerName, messageId: `msg_${this.sent.length}` };
  }
}

function extractOtp(text: string): string {
  const match = text.match(/\b(\d{6})\b/);
  if (!match) throw new Error(`OTP not found in email body: ${text}`);
  return match[1]!;
}

test('zero fake data on boot, Email OTP -> onboarding -> password login, Admin login & reset strictly to remijerphin@gmail.com', async () => {
  const repo = new InMemoryCleanSpotRepository();
  const emailer = new CapturingEmailProvider();
  const authSetup = new AuthService(repo, emailer);
  await authSetup.ensureAdminAccount();

  const handler = createCleanSpotHandler({
    repo,
    tokenVerifier: new HmacSessionTokenVerifier(),
    emailProvider: emailer,
  });

  const server = createServer((req, res) => void handler(req, res));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Fresh repository starts with ZERO fake reports/events/posts
    const initialReports = await fetch(`${baseUrl}/api/v1/reports`).then(
      (r) => r.json() as Promise<{ data: { items: unknown[] } }>,
    );
    assert.equal(initialReports.data.items.length, 0);

    // 2. User requests OTP via email
    const otpReq = await fetch(`${baseUrl}/api/v1/auth/otp/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'citizen.real@example.com' }),
    });
    assert.equal(otpReq.status, 200);
    assert.equal(emailer.sent.length, 1);
    assert.equal(emailer.sent[0]!.to, 'citizen.real@example.com');
    const otpCode = extractOtp(emailer.sent[0]!.text);

    // 3. Verify OTP -> receives HMAC token & needsOnboarding=true
    const verifyRes = await fetch(`${baseUrl}/api/v1/auth/otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'citizen.real@example.com', otp: otpCode }),
    }).then((r) => r.json() as Promise<{ ok: boolean; data: { accessToken: string; needsOnboarding: boolean } }>);
    assert.equal(verifyRes.ok, true);
    assert.equal(verifyRes.data.needsOnboarding, true);

    // 4. Complete profile onboarding (name, password, DOB, address, volunteer role)
    const onboardRes = await fetch(`${baseUrl}/api/v1/auth/profile/setup`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${verifyRes.data.accessToken}`,
      },
      body: JSON.stringify({
        fullName: 'Riya Sharma',
        password: 'strongpassword123',
        dateOfBirth: '1998-05-14',
        address: '12th Main Indiranagar, Bengaluru',
        primaryRole: 'volunteer',
      }),
    });
    assert.equal(onboardRes.status, 200);

    // 5. Returning password login works
    const pwLogin = await fetch(`${baseUrl}/api/v1/auth/login-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'citizen.real@example.com', password: 'strongpassword123' }),
    }).then((r) => r.json() as Promise<{ ok: boolean; data: { accessToken: string; profile: { fullName: string } } }>);
    assert.equal(pwLogin.ok, true);
    assert.equal(pwLogin.data.profile.fullName, 'Riya Sharma');
    const userToken = pwLogin.data.accessToken;

    // 6. User cannot create reward catalog items (403 FORBIDDEN)
    const nonAdminCatalog = await fetch(`${baseUrl}/api/v1/rewards/catalog`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({ title: 'Test', pointsCost: 50 }),
    });
    assert.equal(nonAdminCatalog.status, 403);

    // 7. Separate Admin Login with team service / servicelearning
    const adminLoginRes = await fetch(`${baseUrl}/api/v1/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: ADMIN_USERNAME, password: 'servicelearning' }),
    }).then((r) => r.json() as Promise<{ ok: boolean; data: { accessToken: string; profile: { primaryRole: string } } }>);
    assert.equal(adminLoginRes.ok, true);
    assert.equal(adminLoginRes.data.profile.primaryRole, 'admin');

    // 8. Admin creates real reward catalog item
    const createReward = await fetch(`${baseUrl}/api/v1/rewards/catalog`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminLoginRes.data.accessToken}`,
      },
      body: JSON.stringify({
        title: 'Metro Day Pass',
        partnerName: 'City Transit',
        pointsCost: 100,
        stockRemaining: 10,
      }),
    });
    assert.equal(createReward.status, 201);

    // 9. Admin password reset sends OTP strictly to remijerphin@gmail.com
    const adminResetReq = await fetch(`${baseUrl}/api/v1/auth/admin/reset-request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'attacker@evil.com' }), // must be ignored
    }).then((r) => r.json() as Promise<{ ok: boolean; data: { targetEmail: string } }>);
    assert.equal(adminResetReq.ok, true);
    assert.equal(adminResetReq.data.targetEmail, ADMIN_RESET_EMAIL);
    const lastMail = emailer.sent[emailer.sent.length - 1]!;
    assert.equal(lastMail.to, ADMIN_RESET_EMAIL);
    const adminOtp = extractOtp(lastMail.text);

    // 10. Confirm admin password reset & verify new password works
    const resetConfirm = await fetch(`${baseUrl}/api/v1/auth/admin/reset-confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ otp: adminOtp, newPassword: 'new-admin-pass-456' }),
    });
    assert.equal(resetConfirm.status, 200);

    const oldLoginFails = await fetch(`${baseUrl}/api/v1/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: ADMIN_USERNAME, password: 'servicelearning' }),
    });
    assert.equal(oldLoginFails.status, 401);

    const newLoginWorks = await fetch(`${baseUrl}/api/v1/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: ADMIN_USERNAME, password: 'new-admin-pass-456' }),
    });
    assert.equal(newLoginWorks.status, 200);

    // 11. CSV export works cleanly on real state
    const csvRes = await fetch(`${baseUrl}/api/v1/analytics/export?format=csv`);
    assert.equal(csvRes.status, 200);
    assert.match(await csvRes.text(), /cleanliness_score/);
  } finally {
    server.close();
  }
});
