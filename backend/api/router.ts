import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { validateTransitionReportInput } from '../../shared/validators/schemas.ts';
import type { ApiResponse, ErrorCode } from '../../shared/types/api.ts';
import type { CleanSpotRepository } from '../database/repository.ts';
import { hasAnyRole, resolveAuthContext, type TokenVerifier } from '../middleware/auth.ts';
import { SlidingWindowRateLimiter } from '../middleware/rate-limit.ts';
import { ReportService } from '../services/report-service.ts';
import { CleanupService } from '../services/cleanup-service.ts';
import { RewardsService } from '../services/rewards-service.ts';
import { CleanlinessAnalyticsService } from '../services/cleanliness-service.ts';
import { NotificationService } from '../services/notification-service.ts';
import { AuthService, type SupabaseAuthBridgeConfig } from '../services/auth-service.ts';
import { GoogleMapsIntegrationService } from '../../integrations/google-maps/maps-service.ts';
import {
  UnconfiguredVisionProvider,
  type AiVisionProvider,
} from '../../integrations/ai-providers/provider-interface.ts';
import {
  UnconfiguredEmailProvider,
  type EmailProvider,
} from '../../integrations/email-providers/email-adapter.ts';
import { UnconfiguredSyntheticDetector } from '../../ai/ai-generated-image-detection/synthetic-detector.ts';
import { AI_CAMERA_CAPABILITY } from '../../ai/ai-camera/camera-architecture.ts';
import { predictHotspotRecurrence } from '../../ai/hotspot-prediction/hotspot-predictor.ts';
import {
  WASTE_CATEGORIES,
  WASTE_CATEGORY_METADATA,
  type WasteCategory,
} from '../../shared/constants/waste-categories.ts';
import type { RoleKey } from '../../shared/constants/report-lifecycle.ts';
import type {
  AdoptedLocation,
  CleanupEvent,
  CommunityPost,
  RewardCatalogItem,
  SupportedLocale,
} from '../../shared/types/domain.ts';

export interface AppDependencies {
  repo: CleanSpotRepository;
  tokenVerifier: TokenVerifier;
  rateLimiter?: SlidingWindowRateLimiter;
  visionProvider?: AiVisionProvider;
  emailProvider?: EmailProvider;
  supabaseBridge?: SupabaseAuthBridgeConfig;
}

const SUPPORTED_LOCALES = new Set<SupportedLocale>(['en', 'kn', 'hi', 'ta', 'te', 'ml']);

function sendJson<T>(res: ServerResponse, statusCode: number, body: ApiResponse<T>): void {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function mapErrorToHttp(err: unknown): { status: number; code: ErrorCode; message: string } {
  const message = err instanceof Error ? err.message : 'Unexpected server error';
  if (message.startsWith('VALIDATION_ERROR:')) return { status: 400, code: 'VALIDATION_ERROR', message };
  if (message.startsWith('UNAUTHORIZED:')) return { status: 401, code: 'UNAUTHORIZED', message };
  if (message.startsWith('FORBIDDEN:')) return { status: 403, code: 'FORBIDDEN', message };
  if (message.startsWith('NOT_FOUND:')) return { status: 404, code: 'NOT_FOUND', message };
  if (message.startsWith('CONFLICT:')) return { status: 409, code: 'CONFLICT', message };
  if (message.startsWith('RATE_LIMITED:')) return { status: 429, code: 'RATE_LIMITED', message };
  if (message.startsWith('INVALID_STATE_TRANSITION:')) {
    return { status: 422, code: 'INVALID_STATE_TRANSITION', message };
  }
  if (message.startsWith('CONFIGURATION_REQUIRED:')) {
    return { status: 503, code: 'CONFIGURATION_REQUIRED', message };
  }
  return { status: 500, code: 'INTERNAL_ERROR', message };
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 4_194_304) {
      throw new Error('VALIDATION_ERROR: Request body exceeds 4 MB JSON limit.');
    }
    chunks.push(buf);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new Error('VALIDATION_ERROR: Invalid JSON payload.');
  }
}

function resolveCorsOrigin(reqOrigin: string | undefined): string {
  const configured = (process.env.CORS_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (configured.length === 0) return reqOrigin || '*';
  if (reqOrigin && configured.includes(reqOrigin)) return reqOrigin;
  if (process.env.APP_ENV !== 'production' && reqOrigin && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(reqOrigin)) {
    return reqOrigin;
  }
  return configured[0]!;
}

export function createCleanSpotHandler(deps: AppDependencies) {
  const rateLimiter = deps.rateLimiter ?? new SlidingWindowRateLimiter(300, 60_000);
  const vision = deps.visionProvider ?? new UnconfiguredVisionProvider();
  const emailProvider = deps.emailProvider ?? new UnconfiguredEmailProvider();
  const synthetic = new UnconfiguredSyntheticDetector();
  const notifications = new NotificationService(deps.repo);
  const rewards = new RewardsService(deps.repo, notifications);
  const analytics = new CleanlinessAnalyticsService(deps.repo);
  const maps = new GoogleMapsIntegrationService();
  const authService = new AuthService(deps.repo, emailProvider, deps.supabaseBridge);

  return async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const requestId = randomUUID();
    const timestamp = new Date().toISOString();
    const method = (req.method ?? 'GET').toUpperCase();
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname;

    res.setHeader('Access-Control-Allow-Origin', resolveCorsOrigin(req.headers.origin));
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');

    if (method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const clientIp = req.socket?.remoteAddress ?? 'unknown';
    const rl = rateLimiter.check(clientIp);
    if (!rl.allowed) {
      sendJson(res, 429, {
        ok: false,
        error: { code: 'RATE_LIMITED', message: 'Too many requests.' },
        meta: { requestId, timestamp },
      });
      return;
    }

    try {
      if (method === 'GET' && path === '/health') {
        sendJson(res, 200, {
          ok: true,
          data: {
            service: 'cleanspot-api',
            status: 'healthy',
            integrations: {
              maps: maps.getClientConfigurationStatus(),
              aiVisionConfigured: vision.isConfigured(),
              aiVisionProvider: vision.providerName,
              emailConfigured: emailProvider.isConfigured(),
              emailProvider: emailProvider.providerName,
              aiCamera: AI_CAMERA_CAPABILITY,
            },
          },
          meta: { requestId, timestamp },
        });
        return;
      }

      // --- Separate User Auth (Email OTP + Onboarding + Password) ---
      if (method === 'POST' && path === '/api/v1/auth/otp/request') {
        const body = (await readJsonBody(req)) as { email?: string };
        const result = await authService.requestUserOtp(body.email ?? '', 'user_login');
        sendJson(res, 200, { ok: true, data: result, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'POST' && path === '/api/v1/auth/otp/verify') {
        const body = (await readJsonBody(req)) as { email?: string; otp?: string };
        const result = await authService.verifyUserOtp(body.email ?? '', body.otp ?? '');
        sendJson(res, 200, { ok: true, data: result, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'POST' && path === '/api/v1/auth/login-password') {
        const body = (await readJsonBody(req)) as { email?: string; password?: string };
        const result = await authService.loginUserWithPassword(body.email ?? '', body.password ?? '');
        sendJson(res, 200, { ok: true, data: result, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'POST' && path === '/api/v1/auth/google') {
        const body = (await readJsonBody(req)) as { credential?: string };
        const result = await authService.loginUserWithGoogle(body.credential ?? '');
        sendJson(res, 200, { ok: true, data: result, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'POST' && path === '/api/v1/auth/password/reset-request') {
        const body = (await readJsonBody(req)) as { email?: string };
        const result = await authService.requestUserOtp(body.email ?? '', 'user_password_reset');
        sendJson(res, 200, { ok: true, data: result, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'POST' && path === '/api/v1/auth/password/reset-confirm') {
        const body = (await readJsonBody(req)) as { email?: string; otp?: string; newPassword?: string };
        const result = await authService.confirmUserPasswordReset(
          body.email ?? '',
          body.otp ?? '',
          body.newPassword ?? '',
        );
        sendJson(res, 200, { ok: true, data: result, meta: { requestId, timestamp } });
        return;
      }

      // --- Separate Admin Auth (team service + fixed reset email remijerphin@gmail.com) ---
      if (method === 'POST' && path === '/api/v1/auth/admin/login') {
        const body = (await readJsonBody(req)) as { username?: string; password?: string };
        const result = await authService.loginAdmin(body.username ?? '', body.password ?? '');
        sendJson(res, 200, { ok: true, data: result, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'POST' && path === '/api/v1/auth/admin/reset-request') {
        const result = await authService.requestAdminPasswordReset();
        sendJson(res, 200, { ok: true, data: result, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'POST' && path === '/api/v1/auth/admin/reset-confirm') {
        const body = (await readJsonBody(req)) as { otp?: string; newPassword?: string };
        const result = await authService.confirmAdminPasswordReset(body.otp ?? '', body.newPassword ?? '');
        sendJson(res, 200, { ok: true, data: result, meta: { requestId, timestamp } });
        return;
      }

      // --- Public Civic Data (Strictly real DB state, zero fake data) ---
      if (method === 'GET' && path === '/api/v1/reports') {
        const items = await deps.repo.listReports();
        const clusters = maps.clusterReports(items);
        sendJson(res, 200, {
          ok: true,
          data: { items, clusters },
          meta: { requestId, timestamp },
        });
        return;
      }

      const reportDetailMatch = path.match(/^\/api\/v1\/reports\/([^/]+)$/);
      if (method === 'GET' && reportDetailMatch) {
        const reportId = decodeURIComponent(reportDetailMatch[1]!);
        const report = await deps.repo.getReportById(reportId);
        if (!report) throw new Error('NOT_FOUND: Report not found.');
        const cleanupTask = await deps.repo.getCleanupTaskByReportId(reportId);
        const evidence = cleanupTask ? await deps.repo.listCleanupEvidenceByTask(cleanupTask.id) : [];
        const verification = cleanupTask ? await deps.repo.getLatestVerificationByTask(cleanupTask.id) : null;
        const history = await deps.repo.listReportStatusHistory(reportId);
        sendJson(res, 200, {
          ok: true,
          data: { report, cleanupTask, evidence, verification, history },
          meta: { requestId, timestamp },
        });
        return;
      }

      if (method === 'GET' && path === '/api/v1/hotspots') {
        const hotspots = await deps.repo.listHotspots();
        const items = hotspots.map((h) => ({
          ...h,
          prediction: predictHotspotRecurrence(h),
        }));
        sendJson(res, 200, { ok: true, data: { items }, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'GET' && path === '/api/v1/cleanups') {
        const tasks = await deps.repo.listCleanupTasks();
        sendJson(res, 200, { ok: true, data: { items: tasks }, meta: { requestId, timestamp } });
        return;
      }

      const evidenceGetMatch = path.match(/^\/api\/v1\/cleanups\/([^/]+)\/evidence$/);
      if (method === 'GET' && evidenceGetMatch) {
        const taskId = decodeURIComponent(evidenceGetMatch[1]!);
        const task = await deps.repo.getCleanupTaskById(taskId);
        if (!task) throw new Error('NOT_FOUND: Cleanup task not found.');
        const [evidence, verification] = await Promise.all([
          deps.repo.listCleanupEvidenceByTask(taskId),
          deps.repo.getLatestVerificationByTask(taskId),
        ]);
        sendJson(res, 200, {
          ok: true,
          data: { task, evidence, verification },
          meta: { requestId, timestamp },
        });
        return;
      }

      if (method === 'GET' && path === '/api/v1/analytics/cleanliness') {
        const score = await analytics.computeScopeScore({
          scopeType: 'city',
          scopeId: null,
          scopeLabel: url.searchParams.get('label') ?? 'Citywide Overview',
        });
        sendJson(res, 200, { ok: true, data: score, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'GET' && path === '/api/v1/analytics/export') {
        const format = (url.searchParams.get('format') ?? 'csv').toLowerCase();
        const [score, reports, campaigns] = await Promise.all([
          analytics.computeScopeScore({
            scopeType: 'city',
            scopeId: null,
            scopeLabel: 'CleanSpot Verified Impact',
          }),
          deps.repo.listReports(),
          deps.repo.listSponsorshipCampaigns(),
        ]);

        if (format === 'json') {
          sendJson(res, 200, {
            ok: true,
            data: { generatedAt: timestamp, score, reportCount: reports.length, campaigns, reports },
            meta: { requestId, timestamp },
          });
          return;
        }

        const header = 'report_id,status,waste_category,severity,hazard_level,address,latitude,longitude,verified_at,completed_at';
        const rows = reports.map((r) =>
          [
            r.id,
            r.status,
            r.wasteCategory,
            r.severity,
            r.hazardLevel,
            `"${r.address.replace(/"/g, '""')}"`,
            r.latitude,
            r.longitude,
            r.verifiedAt ?? '',
            r.completedAt ?? '',
          ].join(','),
        );
        const summaryHeader = `\n\nscope_label,cleanliness_score,total_reports,verified_cleanups,unresolved_hotspots,avg_resolution_hours\n"${score.scopeLabel}",${score.score},${score.totalReports},${score.verifiedCleanups},${score.unresolvedHotspots},${score.avgResolutionHours ?? ''}`;
        const csv = [header, ...rows].join('\n') + summaryHeader;

        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="cleanspot-impact-report.csv"',
        });
        res.end(csv);
        return;
      }

      if (method === 'GET' && path === '/api/v1/rewards/catalog') {
        const items = (await deps.repo.listRewardsCatalog()).filter((i) => i.isActive);
        sendJson(res, 200, { ok: true, data: { items }, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'GET' && path === '/api/v1/leaderboard') {
        const items = await rewards.getLeaderboard();
        sendJson(res, 200, { ok: true, data: { items }, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'GET' && path === '/api/v1/events') {
        const items = await deps.repo.listEvents();
        sendJson(res, 200, { ok: true, data: { items }, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'GET' && path === '/api/v1/adopted-streets') {
        const items = await deps.repo.listAdoptedLocations();
        sendJson(res, 200, { ok: true, data: { items }, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'GET' && path === '/api/v1/community/posts') {
        const items = await deps.repo.listCommunityPosts();
        sendJson(res, 200, { ok: true, data: { items }, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'GET' && path === '/api/v1/campaigns') {
        const items = await deps.repo.listSponsorshipCampaigns();
        sendJson(res, 200, { ok: true, data: { items }, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'POST' && path === '/api/v1/geocode/reverse') {
        const body = (await readJsonBody(req)) as { latitude?: number; longitude?: number };
        if (typeof body.latitude !== 'number' || typeof body.longitude !== 'number') {
          throw new Error('VALIDATION_ERROR: latitude and longitude numbers are required.');
        }
        if (maps.isConfigured()) {
          const result = await maps.reverseGeocode(body.latitude, body.longitude);
          sendJson(res, 200, { ok: true, data: result, meta: { requestId, timestamp } });
          return;
        }
        sendJson(res, 200, {
          ok: true,
          data: {
            formattedAddress: `Pin Location (${body.latitude.toFixed(5)}, ${body.longitude.toFixed(5)})`,
            fallback: true,
          },
          meta: { requestId, timestamp },
        });
        return;
      }

      // --- Authenticated Endpoints ---
      const bearerToken = req.headers.authorization?.startsWith('Bearer ')
        ? req.headers.authorization.slice(7).trim()
        : '';
      const requestRepo = bearerToken && deps.repo.forAccessToken
        ? deps.repo.forAccessToken(bearerToken)
        : deps.repo;
      const auth = await resolveAuthContext(req.headers.authorization, deps.tokenVerifier, requestRepo);
      if (!auth) {
        sendJson(res, 401, {
          ok: false,
          error: { code: 'UNAUTHORIZED', message: 'Valid Bearer access token required. Please log in.' },
          meta: { requestId, timestamp },
        });
        return;
      }

      const requestNotifications = new NotificationService(requestRepo);
      const requestRewards = new RewardsService(requestRepo, requestNotifications);
      const requestReports = new ReportService(requestRepo, requestNotifications, vision, synthetic);
      const requestCleanups = new CleanupService(requestRepo, requestNotifications, requestRewards, vision);
      const requestAuthService = new AuthService(requestRepo, emailProvider, deps.supabaseBridge);

      if (method === 'GET' && path === '/api/v1/auth/me') {
        const profile = await requestRepo.getProfileById(auth.userId);
        if (!profile) throw new Error('NOT_FOUND: Profile not found.');
        const creds = await requestRepo.getAuthCredentialsByUserId(auth.userId);
        const [badges, notificationsList] = await Promise.all([
          requestRewards.getBadgeProgress(auth.userId),
          requestRepo.listNotificationsByUser(auth.userId),
        ]);
        const needsOnboarding =
          profile.primaryRole !== 'admin' &&
          (!profile.onboardingComplete || (!deps.supabaseBridge && !creds?.passwordHash));
        sendJson(res, 200, {
          ok: true,
          data: {
            profile,
            needsOnboarding,
            badges,
            unreadNotifications: notificationsList.filter((n) => !n.isRead).length,
          },
          meta: { requestId, timestamp },
        });
        return;
      }

      if (method === 'POST' && path === '/api/v1/auth/profile/setup') {
        const body = (await readJsonBody(req)) as {
          fullName?: string;
          password?: string;
          dateOfBirth?: string;
          address?: string;
          phone?: string | null;
          preferredLocale?: SupportedLocale;
          primaryRole?: RoleKey;
        };
        const result = await requestAuthService.completeUserOnboarding(
          auth.userId,
          {
            fullName: body.fullName ?? '',
            password: body.password ?? '',
            dateOfBirth: body.dateOfBirth ?? '',
            address: body.address ?? '',
            phone: body.phone ?? null,
            preferredLocale: body.preferredLocale,
            primaryRole: body.primaryRole,
          },
          bearerToken,
        );
        sendJson(res, 200, { ok: true, data: result, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'PATCH' && path === '/api/v1/profile/locale') {
        const body = (await readJsonBody(req)) as { locale?: string };
        if (!body.locale || !SUPPORTED_LOCALES.has(body.locale as SupportedLocale)) {
          throw new Error('VALIDATION_ERROR: locale must be one of en, kn, hi, ta, te, ml.');
        }
        const profile = await requestRepo.getProfileById(auth.userId);
        if (!profile) throw new Error('NOT_FOUND: Profile not found.');
        profile.preferredLocale = body.locale as SupportedLocale;
        profile.updatedAt = new Date().toISOString();
        const saved = await requestRepo.saveProfile(profile);
        sendJson(res, 200, { ok: true, data: { profile: saved }, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'POST' && path === '/api/v1/ai/classify') {
        const body = (await readJsonBody(req)) as {
          imageBase64OrUrl?: string;
          mimeType?: string;
          userSelectedCategory?: string;
        };
        const selected = WASTE_CATEGORIES.includes(body.userSelectedCategory as WasteCategory)
          ? (body.userSelectedCategory as WasteCategory)
          : 'mixed_waste';
        if (vision.isConfigured() && typeof body.imageBase64OrUrl === 'string') {
          const outcome = await vision.analyzeWasteImage({
            imageBase64OrUrl: body.imageBase64OrUrl,
            mimeType: typeof body.mimeType === 'string' ? body.mimeType : 'image/jpeg',
            contextHint: selected,
          });
          sendJson(res, 200, {
            ok: true,
            data: {
              configured: true,
              ...outcome,
              metadata: WASTE_CATEGORY_METADATA[outcome.predictedCategory],
            },
            meta: { requestId, timestamp },
          });
          return;
        }
        sendJson(res, 200, {
          ok: true,
          data: {
            configured: false,
            providerName: vision.providerName,
            wasteDetected: null,
            predictedCategory: selected,
            confidence: null,
            metadata: WASTE_CATEGORY_METADATA[selected],
            note: 'AI vision classification is advisory; human/moderator rules apply when unconfigured.',
          },
          meta: { requestId, timestamp },
        });
        return;
      }

      if (method === 'POST' && path === '/api/v1/reports') {
        const body = await readJsonBody(req);
        const result = await requestReports.submitReport(auth, body);
        sendJson(res, 201, { ok: true, data: result, meta: { requestId, timestamp } });
        return;
      }

      const transitionMatch = path.match(/^\/api\/v1\/reports\/([^/]+)\/transition$/);
      if (method === 'POST' && transitionMatch) {
        const body = await readJsonBody(req);
        const parsed = validateTransitionReportInput(body);
        if (!parsed.success) {
          throw new Error(`VALIDATION_ERROR: ${parsed.issues.map((i) => i.message).join('; ')}`);
        }
        const result = await requestReports.transitionReportStatus(
          auth,
          decodeURIComponent(transitionMatch[1]!),
          parsed.data.toStatus,
          parsed.data.reason,
        );
        sendJson(res, 200, { ok: true, data: result, meta: { requestId, timestamp } });
        return;
      }

      const claimMatch = path.match(/^\/api\/v1\/cleanups\/([^/]+)\/claim$/);
      if (method === 'POST' && claimMatch) {
        const task = await requestCleanups.claimTask(auth, decodeURIComponent(claimMatch[1]!));
        sendJson(res, 200, { ok: true, data: task, meta: { requestId, timestamp } });
        return;
      }

      const startMatch = path.match(/^\/api\/v1\/cleanups\/([^/]+)\/start$/);
      if (method === 'POST' && startMatch) {
        const task = await requestCleanups.startCleaning(auth, decodeURIComponent(startMatch[1]!));
        sendJson(res, 200, { ok: true, data: task, meta: { requestId, timestamp } });
        return;
      }

      const evidenceMatch = path.match(/^\/api\/v1\/cleanups\/([^/]+)\/evidence$/);
      if (method === 'POST' && evidenceMatch) {
        const body = await readJsonBody(req);
        const result = await requestCleanups.submitEvidence(
          auth,
          decodeURIComponent(evidenceMatch[1]!),
          body,
        );
        sendJson(res, 200, { ok: true, data: result, meta: { requestId, timestamp } });
        return;
      }

      const verifyMatch = path.match(/^\/api\/v1\/cleanups\/([^/]+)\/verify$/);
      if (method === 'POST' && verifyMatch) {
        const body = (await readJsonBody(req)) as { decision?: string; notes?: string };
        if (body.decision !== 'approved' && body.decision !== 'rejected') {
          throw new Error('VALIDATION_ERROR: decision must be approved or rejected.');
        }
        const result = await requestCleanups.approveOrRejectCleanup(
          auth,
          decodeURIComponent(verifyMatch[1]!),
          body.decision,
          typeof body.notes === 'string' ? body.notes : '',
        );
        sendJson(res, 200, { ok: true, data: result, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'GET' && path === '/api/v1/rewards/wallet') {
        const wallet = await requestRewards.getWalletSummary(auth.userId);
        sendJson(res, 200, { ok: true, data: wallet, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'POST' && path === '/api/v1/rewards/redeem') {
        const body = (await readJsonBody(req)) as { rewardId?: string };
        if (!body.rewardId || typeof body.rewardId !== 'string') {
          throw new Error('VALIDATION_ERROR: rewardId is required.');
        }
        const redemption = await requestRewards.redeemCatalogItem({
          userId: auth.userId,
          rewardId: body.rewardId,
          requestId,
        });
        sendJson(res, 200, { ok: true, data: redemption, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'POST' && path === '/api/v1/rewards/catalog') {
        if (!hasAnyRole(auth, ['admin'])) {
          throw new Error('FORBIDDEN: Only administrators can manage the reward catalog.');
        }
        const body = (await readJsonBody(req)) as Partial<RewardCatalogItem>;
        if (!body.title || typeof body.pointsCost !== 'number' || body.pointsCost <= 0) {
          throw new Error('VALIDATION_ERROR: title and positive pointsCost are required.');
        }
        const item: RewardCatalogItem = {
          id: randomUUID(),
          title: body.title.trim(),
          partnerName: (body.partnerName ?? 'CleanSpot Partner').trim(),
          category: body.category ?? 'voucher',
          pointsCost: body.pointsCost,
          stockRemaining: typeof body.stockRemaining === 'number' && body.stockRemaining >= 0 ? body.stockRemaining : 50,
          description: (body.description ?? '').trim(),
          isActive: true,
        };
        const saved = await requestRepo.saveRewardCatalogItem(item);
        sendJson(res, 201, { ok: true, data: { item: saved }, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'POST' && path === '/api/v1/events') {
        if (!hasAnyRole(auth, ['ngo_coordinator', 'authority_officer', 'admin'])) {
          throw new Error('FORBIDDEN: Only NGO coordinators, authorities, or admins can organize cleanup drives.');
        }
        const body = (await readJsonBody(req)) as Partial<CleanupEvent>;
        if (!body.title || body.title.trim().length < 4 || !body.address) {
          throw new Error('VALIDATION_ERROR: Event title and address are required.');
        }
        const profile = await requestRepo.getProfileById(auth.userId);
        const event: CleanupEvent = {
          id: randomUUID(),
          title: body.title.trim(),
          description: (body.description ?? '').trim(),
          organizerNgoName: profile?.displayName ?? 'Community Organizer',
          organizerUserId: auth.userId,
          address: body.address.trim(),
          latitude: typeof body.latitude === 'number' ? body.latitude : 12.9716,
          longitude: typeof body.longitude === 'number' ? body.longitude : 77.5946,
          startsAt: body.startsAt ?? new Date(Date.now() + 3 * 86_400_000).toISOString(),
          endsAt: body.endsAt ?? new Date(Date.now() + 3 * 86_400_000 + 3 * 3_600_000).toISOString(),
          volunteerCapacity: typeof body.volunteerCapacity === 'number' && body.volunteerCapacity > 0 ? body.volunteerCapacity : 30,
          rsvpUserIds: [auth.userId],
          status: 'upcoming',
          createdAt: timestamp,
        };
        const saved = await requestRepo.saveEvent(event);
        sendJson(res, 201, { ok: true, data: { event: saved }, meta: { requestId, timestamp } });
        return;
      }

      const rsvpMatch = path.match(/^\/api\/v1\/events\/([^/]+)\/rsvp$/);
      if (method === 'POST' && rsvpMatch) {
        const eventId = decodeURIComponent(rsvpMatch[1]!);
        const events = await requestRepo.listEvents();
        const event = events.find((e) => e.id === eventId);
        if (!event) throw new Error('NOT_FOUND: Cleanup event not found.');
        const already = event.rsvpUserIds.includes(auth.userId);
        if (already) {
          event.rsvpUserIds = event.rsvpUserIds.filter((id) => id !== auth.userId);
        } else {
          if (event.rsvpUserIds.length >= event.volunteerCapacity) {
            throw new Error('CONFLICT: Cleanup drive is already at capacity.');
          }
          event.rsvpUserIds = [...event.rsvpUserIds, auth.userId];
        }
        const saved = await requestRepo.saveEvent(event);
        sendJson(res, 200, { ok: true, data: { event: saved, joined: !already }, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'POST' && path === '/api/v1/adopted-streets') {
        const body = (await readJsonBody(req)) as Partial<AdoptedLocation>;
        if (!body.streetName || body.streetName.trim().length < 3) {
          throw new Error('VALIDATION_ERROR: streetName is required.');
        }
        const profile = await requestRepo.getProfileById(auth.userId);
        const adopted: AdoptedLocation = {
          id: randomUUID(),
          streetName: body.streetName.trim(),
          neighbourhood: (body.neighbourhood ?? 'Local Ward').trim(),
          adopterName: profile?.displayName ?? 'Community Steward',
          adopterUserId: auth.userId,
          adopterType: auth.role === 'ngo_coordinator' ? 'ngo' : auth.role === 'sponsor_manager' ? 'sponsor' : 'citizen',
          latitude: typeof body.latitude === 'number' ? body.latitude : 12.9716,
          longitude: typeof body.longitude === 'number' ? body.longitude : 77.5946,
          inspectionIntervalDays: 7,
          lastInspectedAt: timestamp,
          cleanupsCompleted: 0,
          status: 'active',
          createdAt: timestamp,
        };
        const saved = await requestRepo.saveAdoptedLocation(adopted);
        sendJson(res, 201, { ok: true, data: { adoptedLocation: saved }, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'POST' && path === '/api/v1/community/posts') {
        const body = (await readJsonBody(req)) as Partial<CommunityPost>;
        if (!body.title || body.title.trim().length < 3 || !body.body || body.body.trim().length < 5) {
          throw new Error('VALIDATION_ERROR: title and body are required.');
        }
        const profile = await requestRepo.getProfileById(auth.userId);
        const post: CommunityPost = {
          id: randomUUID(),
          authorId: auth.userId,
          authorName: profile?.displayName ?? 'CleanSpot Member',
          authorRole: auth.role,
          title: body.title.trim(),
          body: body.body.trim(),
          tag: body.tag ?? 'cleanup_win',
          reportId: body.reportId ?? null,
          likesCount: 0,
          likedByUserIds: [],
          createdAt: timestamp,
        };
        const saved = await requestRepo.saveCommunityPost(post);
        sendJson(res, 201, { ok: true, data: { post: saved }, meta: { requestId, timestamp } });
        return;
      }

      const likeMatch = path.match(/^\/api\/v1\/community\/posts\/([^/]+)\/like$/);
      if (method === 'POST' && likeMatch) {
        const postId = decodeURIComponent(likeMatch[1]!);
        const posts = await requestRepo.listCommunityPosts();
        const post = posts.find((p) => p.id === postId);
        if (!post) throw new Error('NOT_FOUND: Community post not found.');
        const hasLiked = post.likedByUserIds.includes(auth.userId);
        if (hasLiked) {
          post.likedByUserIds = post.likedByUserIds.filter((id) => id !== auth.userId);
        } else {
          post.likedByUserIds = [...post.likedByUserIds, auth.userId];
        }
        post.likesCount = post.likedByUserIds.length;
        const saved = await requestRepo.saveCommunityPost(post);
        sendJson(res, 200, { ok: true, data: { post: saved }, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'POST' && path === '/api/v1/campaigns') {
        if (!hasAnyRole(auth, ['sponsor_manager', 'admin'])) {
          throw new Error('FORBIDDEN: Only CSR sponsors or admins can create sponsorship campaigns.');
        }
        const body = (await readJsonBody(req)) as {
          title?: string;
          description?: string;
          neighbourhoodLabel?: string;
          budgetAmount?: number;
          fundedCleanupsTarget?: number;
        };
        if (!body.title || body.title.trim().length < 4) {
          throw new Error('VALIDATION_ERROR: Campaign title is required.');
        }
        const profile = await requestRepo.getProfileById(auth.userId);
        const saved = await requestRepo.saveSponsorshipCampaign({
          id: randomUUID(),
          sponsorName: profile?.fullName || profile?.displayName || 'CSR Partner',
          title: body.title.trim(),
          description: (body.description ?? '').trim(),
          neighbourhoodLabel: (body.neighbourhoodLabel ?? 'Citywide').trim(),
          budgetAmount: typeof body.budgetAmount === 'number' && body.budgetAmount > 0 ? body.budgetAmount : 100000,
          currency: 'INR',
          status: auth.role === 'admin' ? 'active' : 'pending_approval',
          startsAt: timestamp,
          endsAt: new Date(Date.now() + 60 * 86_400_000).toISOString(),
          fundedCleanupsTarget: typeof body.fundedCleanupsTarget === 'number' && body.fundedCleanupsTarget > 0 ? body.fundedCleanupsTarget : 25,
          fundedCleanupsCompleted: 0,
        });
        sendJson(res, 201, { ok: true, data: { campaign: saved }, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'GET' && path === '/api/v1/notifications') {
        const items = await requestRepo.listNotificationsByUser(auth.userId);
        sendJson(res, 200, { ok: true, data: { items }, meta: { requestId, timestamp } });
        return;
      }

      const readNotifMatch = path.match(/^\/api\/v1\/notifications\/([^/]+)\/read$/);
      if (method === 'PATCH' && readNotifMatch) {
        const item = await requestRepo.markNotificationRead(
          decodeURIComponent(readNotifMatch[1]!),
          auth.userId,
        );
        if (!item) throw new Error('NOT_FOUND: Notification not found.');
        sendJson(res, 200, { ok: true, data: { item }, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'GET' && path === '/api/v1/admin/users') {
        if (!hasAnyRole(auth, ['admin', 'moderator'])) {
          throw new Error('FORBIDDEN: Admin or moderator access required.');
        }
        const items = await requestRepo.listProfiles();
        sendJson(res, 200, { ok: true, data: { items }, meta: { requestId, timestamp } });
        return;
      }

      if (method === 'GET' && path === '/api/v1/audit-logs') {
        if (!hasAnyRole(auth, ['admin', 'moderator', 'authority_officer'])) {
          throw new Error('FORBIDDEN: Audit logs require admin, moderator, or authority access.');
        }
        const items = await requestRepo.listAuditLogs();
        sendJson(res, 200, { ok: true, data: { items }, meta: { requestId, timestamp } });
        return;
      }

      sendJson(res, 404, {
        ok: false,
        error: { code: 'NOT_FOUND', message: `Route ${method} ${path} not found.` },
        meta: { requestId, timestamp },
      });
    } catch (err) {
      const mapped = mapErrorToHttp(err);
      sendJson(res, mapped.status, {
        ok: false,
        error: { code: mapped.code, message: mapped.message },
        meta: { requestId, timestamp },
      });
    }
  };
}
