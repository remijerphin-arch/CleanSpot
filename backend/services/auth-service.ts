import {
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import type { RoleKey } from '../../shared/constants/report-lifecycle.ts';
import type { EmailProvider } from '../../integrations/email-providers/email-adapter.ts';
import type { SupabaseHttpClient } from '../../integrations/supabase/rest-client.ts';
import { mapSupabaseProfileRow } from '../database/supabase-repository.ts';
import type { CleanSpotRepository } from '../database/repository.ts';
import type { Profile, SupportedLocale } from '../../shared/types/domain.ts';
import type { TokenVerifier } from '../middleware/auth.ts';

export const ADMIN_USERNAME = (process.env.CLEANSPOT_ADMIN_USERNAME ?? 'team service').trim();
export const ADMIN_RESET_EMAIL = 'remijerphin@gmail.com';
const INITIAL_ADMIN_PASSWORD = process.env.CLEANSPOT_ADMIN_INITIAL_PASSWORD ?? 'servicelearning';

const USER_ALLOWED_ROLES: readonly RoleKey[] = [
  'citizen',
  'volunteer',
  'ngo_coordinator',
  'authority_officer',
  'sponsor_manager',
];

const SESSION_SECRET =
  process.env.CLEANSPOT_SESSION_SECRET ||
  createHmac('sha256', 'cleanspot-local-session-seed')
    .update(process.env.RESEND_API_KEY || process.env.API_PORT || 'cleanspot-dev')
    .digest('hex');

const OTP_TTL_MS = 10 * 60_000;
const SESSION_TTL_MS = 7 * 86_400_000;

function hashPassword(password: string, saltHex: string): string {
  return scryptSync(password, saltHex, 64).toString('hex');
}

function hashOtp(email: string, otp: string): string {
  return createHmac('sha256', SESSION_SECRET)
    .update(`${email.trim().toLowerCase()}:${otp.trim()}`)
    .digest('hex');
}

function verifySecret(expectedHex: string, actualHex: string): boolean {
  const a = Buffer.from(expectedHex, 'hex');
  const b = Buffer.from(actualHex, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function createSessionToken(userId: string, role: RoleKey): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: userId,
      role,
      exp: Date.now() + SESSION_TTL_MS,
    }),
  ).toString('base64url');
  const sig = createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): { userId: string; role: RoleKey } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  const expectedSig = createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      role?: RoleKey;
      exp?: number;
    };
    if (!parsed.sub || !parsed.exp || Date.now() > parsed.exp) return null;
    return { userId: parsed.sub, role: parsed.role ?? 'citizen' };
  } catch {
    return null;
  }
}

export class HmacSessionTokenVerifier implements TokenVerifier {
  async verify(token: string): Promise<string | null> {
    const decoded = verifySessionToken(token);
    return decoded?.userId ?? null;
  }
}

function mapRpcError(err: unknown): never {
  const msg = err instanceof Error ? err.message : String(err);
  if (/FORBIDDEN:/i.test(msg)) throw new Error(`FORBIDDEN: ${msg.replace(/^.*FORBIDDEN:\s*/i, '')}`);
  if (/UNAUTHORIZED:/i.test(msg)) throw new Error(`UNAUTHORIZED: ${msg.replace(/^.*UNAUTHORIZED:\s*/i, '')}`);
  if (/RATE_LIMITED:/i.test(msg)) throw new Error(`RATE_LIMITED: ${msg.replace(/^.*RATE_LIMITED:\s*/i, '')}`);
  if (/NOT_FOUND:/i.test(msg)) throw new Error(`NOT_FOUND: ${msg.replace(/^.*NOT_FOUND:\s*/i, '')}`);
  if (/VALIDATION_ERROR:/i.test(msg)) throw new Error(`VALIDATION_ERROR: ${msg.replace(/^.*VALIDATION_ERROR:\s*/i, '')}`);
  throw new Error(msg);
}

export interface SupabaseAuthBridgeConfig {
  client: SupabaseHttpClient;
  bridgeSecret: string;
}

export class AuthService {
  private readonly repo: CleanSpotRepository;
  private readonly emailProvider: EmailProvider;
  private readonly supabaseBridge?: SupabaseAuthBridgeConfig;

  constructor(
    repo: CleanSpotRepository,
    emailProvider: EmailProvider,
    supabaseBridge?: SupabaseAuthBridgeConfig,
  ) {
    this.repo = repo;
    this.emailProvider = emailProvider;
    this.supabaseBridge = supabaseBridge;
  }

  private deriveBridgePassword(email: string): string {
    const secret = this.supabaseBridge?.bridgeSecret || SESSION_SECRET;
    return createHmac('sha256', secret)
      .update(`supa-bridge:${email.trim().toLowerCase()}`)
      .digest('hex');
  }

  /** Ensures the single dedicated Admin account exists in local/memory mode (Supabase provisions via migrations). */
  async ensureAdminAccount(): Promise<Profile | null> {
    if (this.supabaseBridge) return null;
    const existing = await this.repo.getProfileByUsername(ADMIN_USERNAME);
    if (existing) return existing;

    const now = new Date().toISOString();
    const adminId = 'admin-team-service';
    const profile: Profile = {
      id: adminId,
      email: ADMIN_RESET_EMAIL,
      username: ADMIN_USERNAME,
      fullName: 'Team Service',
      displayName: 'Team Service (Admin)',
      avatarUrl: null,
      phone: null,
      dateOfBirth: null,
      address: 'CleanSpot Operations Command',
      onboardingComplete: true,
      preferredLocale: 'en',
      homeLatitude: null,
      homeLongitude: null,
      primaryRole: 'admin',
      roles: ['admin', 'moderator'],
      isVerified: true,
      isSuspended: false,
      pointsBalance: 0,
      verifiedCleanupsCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    await this.repo.saveProfile(profile);

    const salt = randomBytes(16).toString('hex');
    await this.repo.saveAuthCredentials({
      userId: adminId,
      email: ADMIN_RESET_EMAIL,
      username: ADMIN_USERNAME,
      salt,
      passwordHash: hashPassword(INITIAL_ADMIN_PASSWORD, salt),
      updatedAt: now,
    });
    return profile;
  }

  async requestUserOtp(rawEmail: string, purpose: 'user_login' | 'user_password_reset' = 'user_login'): Promise<{
    email: string;
    delivered: boolean;
    provider: string;
    message: string;
    expiresInSeconds: number;
    deliveryWarning?: string;
  }> {
    const email = rawEmail.trim().toLowerCase();
    if (!isValidEmail(email)) {
      throw new Error('VALIDATION_ERROR: Please enter a valid email address.');
    }
    if (email === ADMIN_RESET_EMAIL && purpose === 'user_login') {
      const existingAdmin = await this.repo.getProfileByEmail(email);
      if (existingAdmin?.primaryRole === 'admin') {
        throw new Error('FORBIDDEN: This email belongs to the Admin portal. Use Admin Login.');
      }
    }

    const otp = String(randomInt(100_000, 999_999));
    const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();
    const otpHash = hashOtp(email, otp);

    if (this.supabaseBridge) {
      try {
        await this.supabaseBridge.client.rpc('rpc_auth_upsert_otp', {
          p_server_secret: this.supabaseBridge.bridgeSecret,
          p_email: email,
          p_purpose: purpose,
          p_otp_hash: otpHash,
          p_expires_at: expiresAt,
        });
      } catch (e) {
        mapRpcError(e);
      }
    } else {
      await this.repo.saveOtpChallenge({
        id: randomUUID(),
        email,
        purpose,
        otpHash,
        expiresAt,
        attempts: 0,
        createdAt: new Date().toISOString(),
      });
    }

    const subject =
      purpose === 'user_password_reset'
        ? 'CleanSpot Password Reset OTP'
        : 'Your CleanSpot Verification OTP';
    const delivery = await this.emailProvider.send({
      to: email,
      subject,
      text: `Your CleanSpot one-time verification code is ${otp}. It expires in 10 minutes. Never share this code.`,
      html: `<div style="font-family:sans-serif;padding:24px;background:#171e19;color:#ffffff;border-radius:12px;">
        <h2 style="margin:0 0 8px;color:#ffe17c;letter-spacing:1px;">CLEANSPOT.</h2>
        <p style="margin:0 0 16px;color:#b7c6c2;">Use this one-time code to continue:</p>
        <div style="font-size:32px;font-weight:800;letter-spacing:6px;background:#272727;padding:16px 24px;border-radius:8px;display:inline-block;color:#ffe17c;">${otp}</div>
        <p style="margin:16px 0 0;font-size:13px;color:#b7c6c2;">Expires in 10 minutes.</p>
      </div>`,
    });

    if (!delivery.delivered && process.env.APP_ENV !== 'production') {
      console.warn(`[CleanSpot Auth] Email delivery failed for ${email}: ${delivery.reason ?? 'unknown'}. Dev fallback OTP: ${otp}`);
    }

    return {
      email,
      delivered: delivery.delivered,
      provider: delivery.provider,
      expiresInSeconds: OTP_TTL_MS / 1000,
      message: delivery.delivered
        ? `A 6-digit OTP has been sent to ${email}.`
        : `Could not deliver email externally (${delivery.reason ?? 'provider error'}).`,
      ...(delivery.delivered ? {} : { deliveryWarning: delivery.reason }),
    };
  }

  async verifyUserOtp(rawEmail: string, rawOtp: string): Promise<{
    accessToken: string;
    profile: Profile;
    needsOnboarding: boolean;
  }> {
    const email = rawEmail.trim().toLowerCase();
    const otp = rawOtp.trim();
    if (!isValidEmail(email) || !/^\d{6}$/.test(otp)) {
      throw new Error('VALIDATION_ERROR: Valid email and 6-digit OTP are required.');
    }

    if (this.supabaseBridge) {
      const bridgePassword = this.deriveBridgePassword(email);
      let res: { profile: Record<string, unknown>; needsOnboarding: boolean };
      try {
        res = await this.supabaseBridge.client.rpc('rpc_auth_verify_otp', {
          p_server_secret: this.supabaseBridge.bridgeSecret,
          p_email: email,
          p_otp_hash: hashOtp(email, otp),
          p_bridge_password: bridgePassword,
        });
      } catch (e) {
        mapRpcError(e);
      }
      const session = await this.supabaseBridge.client.signInWithPassword(email, bridgePassword);
      return {
        accessToken: session.accessToken,
        profile: mapSupabaseProfileRow(res.profile),
        needsOnboarding: Boolean(res.needsOnboarding),
      };
    }

    const challenge = await this.repo.getLatestOtpChallenge(email, 'user_login');
    if (!challenge) {
      throw new Error('UNAUTHORIZED: No active OTP found. Request a new code.');
    }
    if (Date.now() > Date.parse(challenge.expiresAt)) {
      await this.repo.deleteOtpChallenges(email, 'user_login');
      throw new Error('UNAUTHORIZED: OTP has expired. Request a new code.');
    }
    if (challenge.attempts >= 5) {
      await this.repo.deleteOtpChallenges(email, 'user_login');
      throw new Error('RATE_LIMITED: Too many incorrect OTP attempts. Request a new code.');
    }

    const matches = verifySecret(challenge.otpHash, hashOtp(email, otp));
    if (!matches) {
      challenge.attempts += 1;
      await this.repo.saveOtpChallenge(challenge);
      throw new Error('UNAUTHORIZED: Invalid OTP code.');
    }

    await this.repo.deleteOtpChallenges(email, 'user_login');

    let profile = await this.repo.getProfileByEmail(email);
    const now = new Date().toISOString();
    if (!profile) {
      const localName = email.split('@')[0] || 'Member';
      profile = await this.repo.saveProfile({
        id: randomUUID(),
        email,
        username: null,
        fullName: '',
        displayName: localName,
        avatarUrl: null,
        phone: null,
        dateOfBirth: null,
        address: null,
        onboardingComplete: false,
        preferredLocale: 'en',
        homeLatitude: null,
        homeLongitude: null,
        primaryRole: 'citizen',
        roles: ['citizen'],
        isVerified: true,
        isSuspended: false,
        pointsBalance: 0,
        verifiedCleanupsCount: 0,
        createdAt: now,
        updatedAt: now,
      });
    } else if (profile.primaryRole === 'admin') {
      throw new Error('FORBIDDEN: Admin accounts must sign in via the Admin Portal.');
    }

    const creds = await this.repo.getAuthCredentialsByUserId(profile.id);
    const needsOnboarding = !profile.onboardingComplete || !creds?.passwordHash;
    const accessToken = createSessionToken(profile.id, profile.primaryRole);

    return { accessToken, profile, needsOnboarding };
  }

  async completeUserOnboarding(
    userId: string,
    input: {
      fullName: string;
      password: string;
      dateOfBirth: string;
      address: string;
      phone?: string | null;
      preferredLocale?: SupportedLocale;
      primaryRole?: RoleKey;
    },
    currentBearerToken?: string,
  ): Promise<{ profile: Profile; accessToken: string }> {
    const fullName = (input.fullName ?? '').trim();
    const address = (input.address ?? '').trim();
    const dob = (input.dateOfBirth ?? '').trim();
    const password = input.password ?? '';

    if (fullName.length < 2) {
      throw new Error('VALIDATION_ERROR: Full name is required (min 2 characters).');
    }
    if (password.length < 6) {
      throw new Error('VALIDATION_ERROR: Password must be at least 6 characters.');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
      throw new Error('VALIDATION_ERROR: Date of birth must be in YYYY-MM-DD format.');
    }
    if (address.length < 5) {
      throw new Error('VALIDATION_ERROR: Residential or operational address is required.');
    }

    const chosenRole: RoleKey =
      input.primaryRole && USER_ALLOWED_ROLES.includes(input.primaryRole)
        ? input.primaryRole
        : 'citizen';

    if (this.supabaseBridge) {
      let row: Record<string, unknown>;
      try {
        row = await this.supabaseBridge.client.rpc('rpc_auth_complete_onboarding', {
          p_server_secret: this.supabaseBridge.bridgeSecret,
          p_user_id: userId,
          p_full_name: fullName,
          p_password: password,
          p_dob: dob,
          p_address: address,
          p_phone: input.phone ? input.phone.trim() : null,
          p_role: chosenRole,
          p_locale: input.preferredLocale ?? 'en',
        });
      } catch (e) {
        mapRpcError(e);
      }
      const profile = mapSupabaseProfileRow(row);
      return {
        profile,
        accessToken: currentBearerToken || '',
      };
    }

    const profile = await this.repo.getProfileById(userId);
    if (!profile) throw new Error('NOT_FOUND: Profile not found.');
    if (profile.primaryRole === 'admin') {
      throw new Error('FORBIDDEN: Use Admin settings for admin profiles.');
    }

    const now = new Date().toISOString();
    profile.fullName = fullName;
    profile.displayName = fullName;
    profile.dateOfBirth = dob;
    profile.address = address;
    profile.phone = input.phone ? input.phone.trim() : profile.phone;
    if (input.preferredLocale) profile.preferredLocale = input.preferredLocale;
    profile.primaryRole = chosenRole;
    profile.roles = [chosenRole];
    profile.onboardingComplete = true;
    profile.updatedAt = now;

    const saved = await this.repo.saveProfile(profile);
    const salt = randomBytes(16).toString('hex');
    await this.repo.saveAuthCredentials({
      userId: saved.id,
      email: saved.email ?? '',
      username: saved.username ?? null,
      salt,
      passwordHash: hashPassword(password, salt),
      updatedAt: now,
    });

    const accessToken = createSessionToken(saved.id, saved.primaryRole);
    return { profile: saved, accessToken };
  }

  async loginUserWithPassword(rawEmail: string, password: string): Promise<{
    accessToken: string;
    profile: Profile;
  }> {
    const email = rawEmail.trim().toLowerCase();
    if (!isValidEmail(email) || !password) {
      throw new Error('VALIDATION_ERROR: Email and password are required.');
    }

    if (this.supabaseBridge) {
      const bridgePassword = this.deriveBridgePassword(email);
      let row: Record<string, unknown>;
      try {
        row = await this.supabaseBridge.client.rpc('rpc_auth_verify_password', {
          p_server_secret: this.supabaseBridge.bridgeSecret,
          p_email: email,
          p_password: password,
          p_bridge_password: bridgePassword,
        });
      } catch (e) {
        mapRpcError(e);
      }
      const session = await this.supabaseBridge.client.signInWithPassword(email, bridgePassword);
      return {
        accessToken: session.accessToken,
        profile: mapSupabaseProfileRow(row),
      };
    }

    const profile = await this.repo.getProfileByEmail(email);
    if (!profile) {
      throw new Error('UNAUTHORIZED: Invalid email or password.');
    }
    if (profile.primaryRole === 'admin') {
      throw new Error('FORBIDDEN: Admin must sign in through the dedicated Admin Login.');
    }
    const creds = await this.repo.getAuthCredentialsByUserId(profile.id);
    if (!creds) {
      throw new Error('UNAUTHORIZED: Password not set yet. Sign in with Email OTP first.');
    }
    const valid = verifySecret(creds.passwordHash, hashPassword(password, creds.salt));
    if (!valid) {
      throw new Error('UNAUTHORIZED: Invalid email or password.');
    }

    return {
      accessToken: createSessionToken(profile.id, profile.primaryRole),
      profile,
    };
  }

  async loginUserWithGoogle(idToken: string): Promise<{
    accessToken: string;
    profile: Profile;
    needsOnboarding: boolean;
  }> {
    const token = idToken.trim();
    if (!token) {
      throw new Error('VALIDATION_ERROR: Google ID token credential is required.');
    }
    const configuredClientId = (process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '').trim();
    if (!configuredClientId) {
      throw new Error('CONFIGURATION_REQUIRED: GOOGLE_CLIENT_ID is not configured on the server.');
    }

    const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`);
    if (!res.ok) {
      throw new Error('UNAUTHORIZED: Invalid Google ID token.');
    }
    const info = (await res.json()) as {
      aud?: string;
      email?: string;
      email_verified?: string | boolean;
      name?: string;
      picture?: string;
      iss?: string;
    };
    if (
      info.aud !== configuredClientId ||
      !info.email ||
      (info.email_verified !== true && info.email_verified !== 'true') ||
      !['accounts.google.com', 'https://accounts.google.com'].includes(info.iss ?? '')
    ) {
      throw new Error('UNAUTHORIZED: Google token audience, issuer, or verified email check failed.');
    }

    const email = info.email.trim().toLowerCase();
    const fullName = (info.name ?? '').trim();
    const avatarUrl = info.picture ?? null;

    if (this.supabaseBridge) {
      const bridgePassword = this.deriveBridgePassword(email);
      let rpcRes: { profile: Record<string, unknown>; needsOnboarding: boolean };
      try {
        rpcRes = await this.supabaseBridge.client.rpc('rpc_auth_google_login', {
          p_server_secret: this.supabaseBridge.bridgeSecret,
          p_email: email,
          p_full_name: fullName,
          p_avatar_url: avatarUrl,
          p_bridge_password: bridgePassword,
        });
      } catch (e) {
        mapRpcError(e);
      }
      const session = await this.supabaseBridge.client.signInWithPassword(email, bridgePassword);
      return {
        accessToken: session.accessToken,
        profile: mapSupabaseProfileRow(rpcRes.profile),
        needsOnboarding: Boolean(rpcRes.needsOnboarding),
      };
    }

    let profile = await this.repo.getProfileByEmail(email);
    const now = new Date().toISOString();
    if (!profile) {
      profile = await this.repo.saveProfile({
        id: randomUUID(),
        email,
        username: null,
        fullName,
        displayName: fullName || email.split('@')[0] || 'Member',
        avatarUrl,
        phone: null,
        dateOfBirth: null,
        address: null,
        onboardingComplete: false,
        preferredLocale: 'en',
        homeLatitude: null,
        homeLongitude: null,
        primaryRole: 'citizen',
        roles: ['citizen'],
        isVerified: true,
        isSuspended: false,
        pointsBalance: 0,
        verifiedCleanupsCount: 0,
        createdAt: now,
        updatedAt: now,
      });
    } else if (profile.primaryRole === 'admin') {
      throw new Error('FORBIDDEN: Admin accounts must sign in via the Admin Portal.');
    }

    const creds = await this.repo.getAuthCredentialsByUserId(profile.id);
    const needsOnboarding = !profile.onboardingComplete || !creds?.passwordHash;
    return {
      accessToken: createSessionToken(profile.id, profile.primaryRole),
      profile,
      needsOnboarding,
    };
  }

  async confirmUserPasswordReset(rawEmail: string, rawOtp: string, newPassword: string): Promise<{ ok: true }> {
    const email = rawEmail.trim().toLowerCase();
    const otp = rawOtp.trim();
    if (!isValidEmail(email) || !/^\d{6}$/.test(otp) || newPassword.length < 6) {
      throw new Error('VALIDATION_ERROR: Valid email, 6-digit OTP, and password (min 6 chars) are required.');
    }

    if (this.supabaseBridge) {
      try {
        await this.supabaseBridge.client.rpc('rpc_auth_reset_user_password', {
          p_server_secret: this.supabaseBridge.bridgeSecret,
          p_email: email,
          p_otp_hash: hashOtp(email, otp),
          p_new_password: newPassword,
        });
        return { ok: true };
      } catch (e) {
        mapRpcError(e);
      }
    }

    const challenge = await this.repo.getLatestOtpChallenge(email, 'user_password_reset');
    if (!challenge || Date.now() > Date.parse(challenge.expiresAt)) {
      throw new Error('UNAUTHORIZED: Password reset OTP missing or expired.');
    }
    if (!verifySecret(challenge.otpHash, hashOtp(email, otp))) {
      challenge.attempts += 1;
      await this.repo.saveOtpChallenge(challenge);
      throw new Error('UNAUTHORIZED: Invalid reset OTP.');
    }

    const profile = await this.repo.getProfileByEmail(email);
    if (!profile || profile.primaryRole === 'admin') {
      throw new Error('NOT_FOUND: User account not found.');
    }
    await this.repo.deleteOtpChallenges(email, 'user_password_reset');

    const salt = randomBytes(16).toString('hex');
    await this.repo.saveAuthCredentials({
      userId: profile.id,
      email,
      username: profile.username ?? null,
      salt,
      passwordHash: hashPassword(newPassword, salt),
      updatedAt: new Date().toISOString(),
    });
    return { ok: true };
  }

  async loginAdmin(username: string, password: string): Promise<{
    accessToken: string;
    profile: Profile;
  }> {
    const cleanUser = username.trim().toLowerCase();
    if (!cleanUser || !password) {
      throw new Error('VALIDATION_ERROR: Admin username and password are required.');
    }

    if (this.supabaseBridge) {
      const bridgePassword = this.deriveBridgePassword(ADMIN_RESET_EMAIL);
      let row: Record<string, unknown>;
      try {
        row = await this.supabaseBridge.client.rpc('rpc_auth_admin_login', {
          p_server_secret: this.supabaseBridge.bridgeSecret,
          p_username: cleanUser,
          p_password: password,
          p_bridge_password: bridgePassword,
        });
      } catch (e) {
        mapRpcError(e);
      }
      const session = await this.supabaseBridge.client.signInWithPassword(ADMIN_RESET_EMAIL, bridgePassword);
      return {
        accessToken: session.accessToken,
        profile: mapSupabaseProfileRow(row),
      };
    }

    await this.ensureAdminAccount();
    const admin = await this.repo.getProfileByUsername(cleanUser);
    if (!admin || admin.primaryRole !== 'admin') {
      throw new Error('UNAUTHORIZED: Invalid admin credentials.');
    }
    const creds = await this.repo.getAuthCredentialsByUserId(admin.id);
    if (!creds || !verifySecret(creds.passwordHash, hashPassword(password, creds.salt))) {
      throw new Error('UNAUTHORIZED: Invalid admin credentials.');
    }

    return {
      accessToken: createSessionToken(admin.id, 'admin'),
      profile: admin,
    };
  }

  /**
   * Sends admin password-reset OTP strictly and exclusively to remijerphin@gmail.com.
   */
  async requestAdminPasswordReset(): Promise<{
    targetEmail: string;
    delivered: boolean;
    provider: string;
    message: string;
    deliveryWarning?: string;
  }> {
    const otp = String(randomInt(100_000, 999_999));
    const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();
    const otpHash = hashOtp(ADMIN_RESET_EMAIL, otp);

    if (this.supabaseBridge) {
      try {
        await this.supabaseBridge.client.rpc('rpc_auth_upsert_otp', {
          p_server_secret: this.supabaseBridge.bridgeSecret,
          p_email: ADMIN_RESET_EMAIL,
          p_purpose: 'admin_password_reset',
          p_otp_hash: otpHash,
          p_expires_at: expiresAt,
        });
      } catch (e) {
        mapRpcError(e);
      }
    } else {
      await this.ensureAdminAccount();
      await this.repo.saveOtpChallenge({
        id: randomUUID(),
        email: ADMIN_RESET_EMAIL,
        purpose: 'admin_password_reset',
        otpHash,
        expiresAt,
        attempts: 0,
        createdAt: new Date().toISOString(),
      });
    }

    const delivery = await this.emailProvider.send({
      to: ADMIN_RESET_EMAIL,
      subject: 'CleanSpot Admin Password Reset OTP',
      text: `Admin password reset requested for "${ADMIN_USERNAME}". Your OTP code is ${otp}. Valid for 10 minutes.`,
      html: `<div style="font-family:sans-serif;padding:24px;background:#171e19;color:#ffffff;border-radius:12px;">
        <h2 style="margin:0 0 8px;color:#ffe17c;">CLEANSPOT ADMIN RESET</h2>
        <p style="margin:0 0 14px;color:#b7c6c2;">Password reset requested for admin <strong>${ADMIN_USERNAME}</strong>.</p>
        <div style="font-size:32px;font-weight:800;letter-spacing:6px;background:#272727;padding:16px 24px;border-radius:8px;display:inline-block;color:#ffe17c;">${otp}</div>
        <p style="margin:14px 0 0;font-size:13px;color:#b7c6c2;">Sent strictly to ${ADMIN_RESET_EMAIL}. Expires in 10 minutes.</p>
      </div>`,
    });

    if (!delivery.delivered && process.env.APP_ENV !== 'production') {
      console.warn(`[CleanSpot Admin Reset] Email delivery failed (${delivery.reason ?? 'unknown'}). Dev fallback OTP for ${ADMIN_RESET_EMAIL}: ${otp}`);
    }

    return {
      targetEmail: ADMIN_RESET_EMAIL,
      delivered: delivery.delivered,
      provider: delivery.provider,
      message: delivery.delivered
        ? `Admin reset OTP sent strictly to ${ADMIN_RESET_EMAIL}.`
        : `Email provider reported an error delivering to ${ADMIN_RESET_EMAIL}.`,
      ...(delivery.delivered ? {} : { deliveryWarning: delivery.reason }),
    };
  }

  async confirmAdminPasswordReset(rawOtp: string, newPassword: string): Promise<{ ok: true }> {
    const otp = rawOtp.trim();
    if (!/^\d{6}$/.test(otp) || newPassword.length < 6) {
      throw new Error('VALIDATION_ERROR: 6-digit OTP and new password (min 6 chars) are required.');
    }

    if (this.supabaseBridge) {
      try {
        await this.supabaseBridge.client.rpc('rpc_auth_admin_reset_confirm', {
          p_server_secret: this.supabaseBridge.bridgeSecret,
          p_otp_hash: hashOtp(ADMIN_RESET_EMAIL, otp),
          p_new_password: newPassword,
        });
        return { ok: true };
      } catch (e) {
        mapRpcError(e);
      }
    }

    const challenge = await this.repo.getLatestOtpChallenge(ADMIN_RESET_EMAIL, 'admin_password_reset');
    if (!challenge || Date.now() > Date.parse(challenge.expiresAt)) {
      throw new Error('UNAUTHORIZED: Admin reset OTP missing or expired.');
    }
    if (!verifySecret(challenge.otpHash, hashOtp(ADMIN_RESET_EMAIL, otp))) {
      challenge.attempts += 1;
      await this.repo.saveOtpChallenge(challenge);
      throw new Error('UNAUTHORIZED: Invalid admin reset OTP.');
    }

    const admin = await this.repo.getProfileByUsername(ADMIN_USERNAME);
    if (!admin) throw new Error('NOT_FOUND: Admin account not found.');
    await this.repo.deleteOtpChallenges(ADMIN_RESET_EMAIL, 'admin_password_reset');

    const salt = randomBytes(16).toString('hex');
    await this.repo.saveAuthCredentials({
      userId: admin.id,
      email: ADMIN_RESET_EMAIL,
      username: ADMIN_USERNAME,
      salt,
      passwordHash: hashPassword(newPassword, salt),
      updatedAt: new Date().toISOString(),
    });
    return { ok: true };
  }
}
