import type { ReportStatus } from '../../shared/constants/report-lifecycle.ts';
import type {
  AdoptedLocation,
  AuditLogEntry,
  AuthCredentialRecord,
  CleanupEvidence,
  CleanupEvent,
  CleanupTask,
  CleanupVerification,
  CommunityPost,
  Hotspot,
  NotificationItem,
  OtpChallengeRecord,
  PointsLedgerEntry,
  Profile,
  Report,
  ReportAiResult,
  ReportImage,
  ReportStatusHistoryEntry,
  RewardCatalogItem,
  RewardTransaction,
  SponsorshipCampaign,
} from '../../shared/types/domain.ts';
import { SupabaseHttpClient } from '../../integrations/supabase/rest-client.ts';
import type { CleanSpotRepository } from './repository.ts';

type Row = Record<string, unknown>;
const one = <T>(rows: T[], entity: string): T => {
  if (rows.length !== 1) throw new Error(`DATABASE_ERROR: Expected one ${entity}, received ${rows.length}.`);
  return rows[0]!;
};
const iso = (value: unknown): string => String(value);
const nullable = <T>(value: unknown): T | null => (value == null ? null : (value as T));

function databaseError(error: unknown): never {
  const message = error instanceof Error ? error.message : String(error);
  if (/\(401\)|\(403\)|permission denied|row-level security/i.test(message)) {
    throw new Error(`FORBIDDEN: Database authorization denied the operation. ${message}`);
  }
  if (/\(404\)|not found/i.test(message)) throw new Error(`NOT_FOUND: ${message}`);
  if (/\(409\)|duplicate key|already /i.test(message)) throw new Error(`CONFLICT: ${message}`);
  throw new Error(`DATABASE_ERROR: ${message}`);
}

export function mapSupabaseProfileRow(row: Row): Profile {
  return {
    id: String(row.id),
    email: nullable<string>(row.email),
    username: nullable<string>(row.username),
    fullName: String(row.full_name ?? ''),
    displayName: String(row.display_name ?? ''),
    avatarUrl: nullable<string>(row.avatar_url),
    phone: nullable<string>(row.phone),
    dateOfBirth: nullable<string>(row.date_of_birth),
    address: nullable<string>(row.address),
    onboardingComplete: Boolean(row.onboarding_complete),
    preferredLocale: (row.preferred_locale as Profile['preferredLocale']) ?? 'en',
    homeLatitude: nullable<number>(row.home_latitude),
    homeLongitude: nullable<number>(row.home_longitude),
    primaryRole: row.primary_role as Profile['primaryRole'],
    roles: [row.primary_role as Profile['primaryRole']],
    isVerified: Boolean(row.is_verified),
    isSuspended: Boolean(row.is_suspended),
    pointsBalance: Number(row.points_balance ?? 0),
    verifiedCleanupsCount: Number(row.verified_cleanups_count ?? 0),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

function image(row: Row): ReportImage {
  return {
    id: String(row.id),
    reportId: String(row.report_id),
    uploaderId: String(row.uploader_id),
    storagePath: String(row.storage_path),
    mimeType: String(row.mime_type),
    fileSizeBytes: Number(row.file_size_bytes),
    widthPx: nullable<number>(row.width_px),
    heightPx: nullable<number>(row.height_px),
    sha256Hash: String(row.sha256_hash),
    perceptualHash: nullable<string>(row.perceptual_hash),
    exifLatitude: nullable<number>(row.exif_latitude),
    exifLongitude: nullable<number>(row.exif_longitude),
    capturedAt: nullable<string>(row.captured_at),
    createdAt: iso(row.created_at),
  };
}

function ai(row: Row): ReportAiResult {
  return {
    id: String(row.id),
    reportId: String(row.report_id),
    providerName: String(row.provider_name),
    isConfigured: Boolean(row.is_configured),
    imageValidityPassed: Boolean(row.image_validity_passed),
    manipulationRisk: row.manipulation_risk as ReportAiResult['manipulationRisk'],
    syntheticClassification: row.synthetic_classification as ReportAiResult['syntheticClassification'],
    syntheticConfidence: nullable<number>(row.synthetic_confidence),
    wasteDetected: nullable<boolean>(row.waste_detected),
    predictedCategory: nullable<ReportAiResult['predictedCategory']>(row.predicted_category),
    classificationConfidence: nullable<number>(row.classification_confidence),
    duplicateScore: nullable<number>(row.duplicate_score),
    duplicateCandidateReportId: nullable<string>(row.duplicate_candidate_report_id),
    reviewRecommendation: row.review_recommendation as ReportAiResult['reviewRecommendation'],
    rawMetadata: (row.raw_metadata ?? {}) as Record<string, unknown>,
    createdAt: iso(row.created_at),
  };
}

function report(row: Row): Report {
  return {
    id: String(row.id),
    reporterId: String(row.reporter_id),
    neighbourhoodId: nullable<string>(row.neighbourhood_id),
    hotspotId: nullable<string>(row.hotspot_id),
    assignedAuthorityId: nullable<string>(row.assigned_authority_id),
    assignedNgoId: nullable<string>(row.assigned_ngo_id),
    assignedTeamId: nullable<string>(row.assigned_team_id),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    address: String(row.address),
    wasteCategory: row.waste_category as Report['wasteCategory'],
    hazardLevel: row.hazard_level as Report['hazardLevel'],
    severity: row.severity as Report['severity'],
    description: String(row.description),
    status: row.status as ReportStatus,
    duplicateOfReportId: nullable<string>(row.duplicate_of_report_id),
    requiresHumanReview: Boolean(row.requires_human_review),
    escalatedToAuthority: Boolean(row.escalated_to_authority),
    verifiedAt: nullable<string>(row.verified_at),
    completedAt: nullable<string>(row.completed_at),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

function task(row: Row): CleanupTask {
  return {
    id: String(row.id),
    reportId: String(row.report_id),
    title: String(row.title),
    instructions: String(row.instructions),
    safetyWarning: String(row.safety_warning),
    isExclusive: Boolean(row.is_exclusive),
    maxVolunteers: Number(row.max_volunteers),
    claimedByUserId: nullable<string>(row.claimed_by_user_id),
    claimedByTeamId: nullable<string>(row.claimed_by_team_id),
    claimedByNgoId: nullable<string>(row.claimed_by_ngo_id),
    claimedAt: nullable<string>(row.claimed_at),
    deadlineAt: nullable<string>(row.deadline_at),
    status: row.status as CleanupTask['status'],
    pointsReward: Number(row.points_reward),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

function evidence(row: Row): CleanupEvidence {
  return {
    id: String(row.id),
    taskId: String(row.task_id),
    submittedBy: String(row.submitted_by),
    phase: row.phase as CleanupEvidence['phase'],
    mediaType: row.media_type as CleanupEvidence['mediaType'],
    storagePath: String(row.storage_path),
    mimeType: String(row.mime_type),
    fileSizeBytes: Number(row.file_size_bytes),
    sha256Hash: String(row.sha256_hash),
    latitude: nullable<number>(row.latitude),
    longitude: nullable<number>(row.longitude),
    capturedAt: nullable<string>(row.captured_at),
    notes: String(row.notes),
    createdAt: iso(row.created_at),
  };
}

const snake = (v: object): Row =>
  Object.fromEntries(
    Object.entries(v)
      .filter(([key]) => !['roles', 'images', 'aiResults'].includes(key))
      .map(([key, value]) => [key.replace(/[A-Z]/g, (x) => `_${x.toLowerCase()}`), value]),
  );

/** PostgREST repository. It always uses the caller JWT for RLS-protected paths, never a service key. */
export class SupabaseCleanSpotRepository implements CleanSpotRepository {
  private readonly client: SupabaseHttpClient;
  private readonly accessToken?: string;

  constructor(client: SupabaseHttpClient, accessToken?: string) {
    this.client = client;
    this.accessToken = accessToken;
  }

  forAccessToken(accessToken: string): CleanSpotRepository {
    return new SupabaseCleanSpotRepository(this.client, accessToken);
  }

  private q<T>(table: string, query: Record<string, string> = {}) {
    return this.client.request<T>({ table, query, bearerToken: this.accessToken });
  }

  private mutate<T>(table: string, method: 'POST' | 'PATCH', body: unknown, query: Record<string, string> = {}) {
    return this.client.request<T>({
      table,
      method,
      body,
      query,
      bearerToken: this.accessToken,
      prefer: query.on_conflict ? 'resolution=merge-duplicates,return=representation' : 'return=representation',
    });
  }

  private async hydrate(row: Row): Promise<Report> {
    const base = report(row);
    const [images, aiResults] = await Promise.all([
      this.q<Row[]>('report_images', { select: '*', report_id: `eq.${base.id}`, order: 'created_at.asc' }),
      this.q<Row[]>('report_ai_results', { select: '*', report_id: `eq.${base.id}`, order: 'created_at.asc' }),
    ]);
    return { ...base, images: images.map(image), aiResults: aiResults.map(ai) };
  }

  async getProfileById(userId: string) {
    try {
      const rows = await this.q<Row[]>('profiles', { select: '*', id: `eq.${userId}` });
      return rows[0] ? mapSupabaseProfileRow(rows[0]) : null;
    } catch (e) {
      databaseError(e);
    }
  }

  async getProfileByEmail(email: string) {
    try {
      const rows = await this.q<Row[]>('profiles', { select: '*', email: `ilike.${email.trim()}` });
      return rows[0] ? mapSupabaseProfileRow(rows[0]) : null;
    } catch (e) {
      databaseError(e);
    }
  }

  async getProfileByUsername(username: string) {
    try {
      const rows = await this.q<Row[]>('profiles', { select: '*', username: `ilike.${username.trim()}` });
      return rows[0] ? mapSupabaseProfileRow(rows[0]) : null;
    } catch (e) {
      databaseError(e);
    }
  }

  async listProfiles() {
    try {
      return (await this.q<Row[]>('profiles', { select: '*', order: 'created_at.desc' })).map(mapSupabaseProfileRow);
    } catch (e) {
      databaseError(e);
    }
  }

  async saveProfile(value: Profile) {
    try {
      return mapSupabaseProfileRow(
        one(await this.mutate<Row[]>('profiles', 'POST', snake(value), { on_conflict: 'id' }), 'profile'),
      );
    } catch (e) {
      databaseError(e);
    }
  }

  async getAuthCredentialsByUserId(_userId: string): Promise<AuthCredentialRecord | null> {
    return null;
  }
  async saveAuthCredentials(_record: AuthCredentialRecord): Promise<void> {}
  async saveOtpChallenge(_challenge: OtpChallengeRecord): Promise<void> {}
  async getLatestOtpChallenge(_email: string, _purpose: OtpChallengeRecord['purpose']): Promise<OtpChallengeRecord | null> {
    return null;
  }
  async deleteOtpChallenges(_email: string, _purpose: OtpChallengeRecord['purpose']): Promise<void> {}

  async createReport(value: Report, images: ReportImage[], aiResult: ReportAiResult) {
    try {
      const saved = one(await this.mutate<Row[]>('reports', 'POST', snake(value)), 'report');
      await this.mutate<Row[]>('report_images', 'POST', images.map(snake));
      await this.mutate<Row[]>('report_ai_results', 'POST', snake(aiResult));
      return this.hydrate(saved);
    } catch (e) {
      databaseError(e);
    }
  }

  async getReportById(id: string) {
    try {
      const rows = await this.q<Row[]>('reports', { select: '*', id: `eq.${id}` });
      return rows[0] ? this.hydrate(rows[0]) : null;
    } catch (e) {
      databaseError(e);
    }
  }

  async listReports(filter?: { status?: ReportStatus; reporterId?: string }) {
    try {
      const rows = await this.q<Row[]>('reports', {
        select: '*',
        order: 'created_at.desc',
        ...(filter?.status ? { status: `eq.${filter.status}` } : {}),
        ...(filter?.reporterId ? { reporter_id: `eq.${filter.reporterId}` } : {}),
      });
      return Promise.all(rows.map((r) => this.hydrate(r)));
    } catch (e) {
      databaseError(e);
    }
  }

  async updateReport(value: Report) {
    try {
      return this.hydrate(one(await this.mutate<Row[]>('reports', 'PATCH', snake(value), { id: `eq.${value.id}` }), 'report'));
    } catch (e) {
      databaseError(e);
    }
  }

  async addReportStatusHistory(value: {
    reportId: string;
    fromStatus: ReportStatus | null;
    toStatus: ReportStatus;
    changedBy: string | null;
    reason: string;
  }) {
    try {
      await this.mutate<Row[]>('report_status_history', 'POST', snake(value));
    } catch (e) {
      databaseError(e);
    }
  }

  async listReportStatusHistory(reportId: string): Promise<ReportStatusHistoryEntry[]> {
    try {
      const rows = await this.q<Row[]>('report_status_history', {
        select: '*',
        report_id: `eq.${reportId}`,
        order: 'created_at.asc',
      });
      return rows.map((r) => ({
        id: String(r.id),
        reportId: String(r.report_id),
        fromStatus: nullable<ReportStatus>(r.from_status),
        toStatus: r.to_status as ReportStatus,
        changedBy: nullable<string>(r.changed_by),
        reason: String(r.reason),
        createdAt: iso(r.created_at),
      }));
    } catch (e) {
      databaseError(e);
    }
  }

  async getKnownReportImageHashes() {
    try {
      return new Set((await this.q<Row[]>('report_images', { select: 'sha256_hash' })).map((x) => String(x.sha256_hash).toLowerCase()));
    } catch (e) {
      databaseError(e);
    }
  }

  async countUserReportsSince(userId: string, sinceIso: string) {
    try {
      return (await this.q<Row[]>('reports', { select: 'id', reporter_id: `eq.${userId}`, created_at: `gte.${sinceIso}` })).length;
    } catch (e) {
      databaseError(e);
    }
  }

  async listHotspots() {
    try {
      return (await this.q<Row[]>('hotspots', { select: '*' })).map((r) => ({
        id: String(r.id),
        neighbourhoodId: nullable<string>(r.neighbourhood_id),
        centerLatitude: Number(r.center_latitude),
        centerLongitude: Number(r.center_longitude),
        radiusMeters: Number(r.radius_meters),
        reportCount: Number(r.report_count),
        reopenedCount: Number(r.reopened_count),
        currentSeverity: r.current_severity as Hotspot['currentSeverity'],
        isRecurring: Boolean(r.is_recurring),
        lastReportedAt: iso(r.last_reported_at),
      }));
    } catch (e) {
      databaseError(e);
    }
  }

  async saveHotspot(value: Hotspot) {
    try {
      const r = one(await this.mutate<Row[]>('hotspots', 'POST', snake(value), { on_conflict: 'id' }), 'hotspot');
      return (await this.listHotspots()).find((h) => h.id === r.id)!;
    } catch (e) {
      databaseError(e);
    }
  }

  async createCleanupTask(value: CleanupTask) {
    try {
      return task(one(await this.mutate<Row[]>('cleanup_tasks', 'POST', snake(value)), 'cleanup task'));
    } catch (e) {
      databaseError(e);
    }
  }

  async getCleanupTaskById(id: string) {
    try {
      const rows = await this.q<Row[]>('cleanup_tasks', { select: '*', id: `eq.${id}` });
      return rows[0] ? task(rows[0]) : null;
    } catch (e) {
      databaseError(e);
    }
  }

  async getCleanupTaskByReportId(id: string) {
    try {
      const rows = await this.q<Row[]>('cleanup_tasks', { select: '*', report_id: `eq.${id}` });
      return rows[0] ? task(rows[0]) : null;
    } catch (e) {
      databaseError(e);
    }
  }

  async listCleanupTasks(filter?: { status?: CleanupTask['status'] }) {
    try {
      return (
        await this.q<Row[]>('cleanup_tasks', {
          select: '*',
          ...(filter?.status ? { status: `eq.${filter.status}` } : {}),
        })
      ).map(task);
    } catch (e) {
      databaseError(e);
    }
  }

  async claimCleanupTaskAtomic(p: { taskId: string; userId: string; teamId?: string | null; ngoId?: string | null }) {
    try {
      return task(
        await this.client.rpc<Row>(
          'claim_cleanup_task',
          { p_task_id: p.taskId, p_user_id: p.userId, p_team_id: p.teamId ?? null, p_ngo_id: p.ngoId ?? null },
          this.accessToken,
        ),
      );
    } catch (e) {
      databaseError(e);
    }
  }

  async updateCleanupTask(value: CleanupTask) {
    try {
      return task(one(await this.mutate<Row[]>('cleanup_tasks', 'PATCH', snake(value), { id: `eq.${value.id}` }), 'cleanup task'));
    } catch (e) {
      databaseError(e);
    }
  }

  async addCleanupEvidence(items: CleanupEvidence[]) {
    try {
      if (items.length === 0) return [];
      return (await this.mutate<Row[]>('cleanup_evidence', 'POST', items.map(snake))).map(evidence);
    } catch (e) {
      databaseError(e);
    }
  }

  async listCleanupEvidenceByTask(taskId: string) {
    try {
      return (await this.q<Row[]>('cleanup_evidence', { select: '*', task_id: `eq.${taskId}` })).map(evidence);
    } catch (e) {
      databaseError(e);
    }
  }

  async getKnownEvidenceHashes() {
    try {
      return new Set((await this.q<Row[]>('cleanup_evidence', { select: 'sha256_hash' })).map((x) => String(x.sha256_hash).toLowerCase()));
    } catch (e) {
      databaseError(e);
    }
  }

  async saveCleanupVerification(value: CleanupVerification) {
    try {
      const r = one(await this.mutate<Row[]>('cleanup_verifications', 'POST', snake(value)), 'cleanup verification');
      return { ...value, id: String(r.id) };
    } catch (e) {
      databaseError(e);
    }
  }

  async getLatestVerificationByTask(taskId: string) {
    try {
      const rows = await this.q<Row[]>('cleanup_verifications', {
        select: '*',
        task_id: `eq.${taskId}`,
        order: 'created_at.desc',
        limit: '1',
      });
      if (!rows[0]) return null;
      const r = rows[0];
      return {
        id: String(r.id),
        taskId: String(r.task_id),
        reportId: String(r.report_id),
        verifierId: nullable<string>(r.verifier_id),
        aiSameLocation: nullable<boolean>(r.ai_same_location),
        aiWasteReduced: nullable<boolean>(r.ai_waste_reduced),
        aiConfidence: nullable<number>(r.ai_confidence),
        evidenceReusedFlag: Boolean(r.evidence_reused_flag),
        decision: r.decision as CleanupVerification['decision'],
        decisionNotes: String(r.decision_notes),
        certificateCode: nullable<string>(r.certificate_code),
        verifiedAt: nullable<string>(r.verified_at),
        createdAt: iso(r.created_at),
      };
    } catch (e) {
      databaseError(e);
    }
  }

  async creditPointsAtomic(p: Parameters<CleanSpotRepository['creditPointsAtomic']>[0]) {
    try {
      const r = await this.client.rpc<Row>(
        'credit_points_atomic',
        {
          p_user_id: p.userId,
          p_tx_type: p.txType,
          p_points_delta: p.pointsDelta,
          p_reference_type: p.referenceType,
          p_reference_id: p.referenceId,
          p_idempotency_key: p.idempotencyKey,
          p_reason: p.reason,
          p_actor_id: p.actorId,
        },
        this.accessToken,
      );
      return {
        id: String(r.id),
        userId: String(r.user_id),
        txType: r.tx_type as PointsLedgerEntry['txType'],
        pointsDelta: Number(r.points_delta),
        balanceAfter: Number(r.balance_after),
        referenceType: String(r.reference_type),
        referenceId: nullable<string>(r.reference_id),
        idempotencyKey: String(r.idempotency_key),
        reason: String(r.reason),
        createdBy: nullable<string>(r.created_by),
        createdAt: iso(r.created_at),
      };
    } catch (e) {
      databaseError(e);
    }
  }

  async listLedgerByUser(userId: string) {
    try {
      const rows = await this.q<Row[]>('points_ledger', { select: '*', user_id: `eq.${userId}`, order: 'created_at.desc' });
      return rows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        txType: r.tx_type as PointsLedgerEntry['txType'],
        pointsDelta: Number(r.points_delta),
        balanceAfter: Number(r.balance_after),
        referenceType: String(r.reference_type),
        referenceId: nullable<string>(r.reference_id),
        idempotencyKey: String(r.idempotency_key),
        reason: String(r.reason),
        createdBy: nullable<string>(r.created_by),
        createdAt: iso(r.created_at),
      }));
    } catch (e) {
      databaseError(e);
    }
  }

  async createRewardTransaction(value: RewardTransaction) {
    try {
      const r = one(await this.mutate<Row[]>('reward_transactions', 'POST', snake(value)), 'reward transaction');
      return {
        id: String(r.id),
        userId: String(r.user_id),
        rewardId: String(r.reward_id),
        ledgerEntryId: String(r.ledger_entry_id),
        pointsSpent: Number(r.points_spent),
        redemptionCode: String(r.redemption_code),
        status: r.status as RewardTransaction['status'],
        createdAt: iso(r.created_at),
        updatedAt: iso(r.updated_at),
      };
    } catch (e) {
      databaseError(e);
    }
  }

  async listRewardTransactionsByUser(userId: string) {
    try {
      const rows = await this.q<Row[]>('reward_transactions', { select: '*', user_id: `eq.${userId}`, order: 'created_at.desc' });
      return rows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        rewardId: String(r.reward_id),
        ledgerEntryId: String(r.ledger_entry_id),
        pointsSpent: Number(r.points_spent),
        redemptionCode: String(r.redemption_code),
        status: r.status as RewardTransaction['status'],
        createdAt: iso(r.created_at),
        updatedAt: iso(r.updated_at),
      }));
    } catch (e) {
      databaseError(e);
    }
  }

  async listRewardsCatalog(): Promise<RewardCatalogItem[]> {
    try {
      const rows = await this.q<Row[]>('rewards', { select: '*', is_active: 'eq.true', order: 'points_cost.asc' });
      return rows.map((r) => ({
        id: String(r.id),
        title: String(r.title),
        partnerName: String(r.partner_name ?? 'CleanSpot Partner'),
        category: (r.category as RewardCatalogItem['category']) ?? 'voucher',
        pointsCost: Number(r.points_cost),
        stockRemaining: Number(r.stock_remaining ?? 0),
        description: String(r.description ?? ''),
        isActive: Boolean(r.is_active),
      }));
    } catch (e) {
      databaseError(e);
    }
  }

  async saveRewardCatalogItem(item: RewardCatalogItem): Promise<RewardCatalogItem> {
    try {
      const r = one(
        await this.mutate<Row[]>(
          'rewards',
          'POST',
          {
            id: item.id,
            title: item.title,
            partner_name: item.partnerName,
            category: item.category,
            description: item.description,
            points_cost: item.pointsCost,
            stock_remaining: item.stockRemaining,
            is_active: item.isActive,
          },
          { on_conflict: 'id' },
        ),
        'reward',
      );
      return { ...item, id: String(r.id) };
    } catch (e) {
      databaseError(e);
    }
  }

  async listEvents(): Promise<CleanupEvent[]> {
    try {
      const [rows, participants] = await Promise.all([
        this.q<Row[]>('cleanup_events', { select: '*', order: 'starts_at.asc' }),
        this.q<Row[]>('event_participants', { select: 'event_id,user_id,rsvp_status' }).catch(() => [] as Row[]),
      ]);
      const rsvpMap = new Map<string, string[]>();
      for (const p of participants) {
        if (p.rsvp_status === 'cancelled') continue;
        const list = rsvpMap.get(String(p.event_id)) ?? [];
        list.push(String(p.user_id));
        rsvpMap.set(String(p.event_id), list);
      }
      return rows.map((r) => ({
        id: String(r.id),
        title: String(r.title),
        description: String(r.description ?? ''),
        organizerNgoName: String(r.organizer_ngo_name ?? 'Community NGO'),
        organizerUserId: String(r.organizer_user_id),
        address: String(r.address),
        latitude: Number(r.latitude),
        longitude: Number(r.longitude),
        startsAt: iso(r.starts_at),
        endsAt: iso(r.ends_at),
        volunteerCapacity: Number(r.volunteer_capacity ?? 25),
        rsvpUserIds: rsvpMap.get(String(r.id)) ?? [],
        status: (r.status as CleanupEvent['status']) ?? 'upcoming',
        createdAt: iso(r.created_at),
      }));
    } catch (e) {
      databaseError(e);
    }
  }

  async saveEvent(event: CleanupEvent): Promise<CleanupEvent> {
    try {
      const r = one(
        await this.mutate<Row[]>(
          'cleanup_events',
          'POST',
          {
            id: event.id,
            organizer_user_id: event.organizerUserId,
            organizer_ngo_name: event.organizerNgoName,
            title: event.title,
            description: event.description,
            address: event.address,
            latitude: event.latitude,
            longitude: event.longitude,
            starts_at: event.startsAt,
            ends_at: event.endsAt,
            volunteer_capacity: event.volunteerCapacity,
            status: event.status,
          },
          { on_conflict: 'id' },
        ),
        'cleanup event',
      );
      return { ...event, id: String(r.id) };
    } catch (e) {
      databaseError(e);
    }
  }

  async listAdoptedLocations(): Promise<AdoptedLocation[]> {
    try {
      const rows = await this.q<Row[]>('adopted_locations', { select: '*', order: 'created_at.desc' });
      return rows.map((r) => ({
        id: String(r.id),
        streetName: String(r.street_name ?? r.street_or_area ?? r.title ?? 'Adopted Street'),
        neighbourhood: String(r.neighbourhood ?? 'City Ward'),
        adopterName: String(r.adopter_name ?? 'Community Steward'),
        adopterUserId: String(r.adopted_by_user_id ?? ''),
        adopterType: (r.adopter_type as AdoptedLocation['adopterType']) ?? 'citizen',
        latitude: Number(r.latitude ?? 12.9716),
        longitude: Number(r.longitude ?? 77.5946),
        inspectionIntervalDays: Number(r.inspection_frequency_days ?? 14),
        lastInspectedAt: iso(r.last_inspected_at ?? r.created_at),
        cleanupsCompleted: Number(r.cleanups_completed ?? 0),
        status: r.status === 'active' ? 'active' : 'needs_inspection',
        createdAt: iso(r.created_at),
      }));
    } catch (e) {
      databaseError(e);
    }
  }

  async saveAdoptedLocation(item: AdoptedLocation): Promise<AdoptedLocation> {
    try {
      await this.mutate<Row[]>(
        'adopted_locations',
        'POST',
        {
          id: item.id,
          title: item.streetName,
          street_or_area: item.streetName,
          street_name: item.streetName,
          neighbourhood: item.neighbourhood,
          adopter_name: item.adopterName,
          adopted_by_user_id: item.adopterUserId || null,
          adopter_type: item.adopterType,
          latitude: item.latitude,
          longitude: item.longitude,
          inspection_frequency_days: item.inspectionIntervalDays,
          last_inspected_at: item.lastInspectedAt,
          cleanups_completed: item.cleanupsCompleted,
          status: item.status === 'active' ? 'active' : 'paused',
        },
        { on_conflict: 'id' },
      );
      return item;
    } catch (e) {
      databaseError(e);
    }
  }

  async listCommunityPosts(): Promise<CommunityPost[]> {
    try {
      const rows = await this.q<Row[]>('social_posts', { select: '*', order: 'created_at.desc' });
      return rows.map((r) => ({
        id: String(r.id),
        authorId: String(r.author_id),
        authorName: String(r.author_name ?? 'CleanSpot Member'),
        authorRole: (r.author_role as CommunityPost['authorRole']) ?? 'citizen',
        title: String(r.title ?? 'Community Update'),
        body: String(r.body),
        tag: (r.tag as CommunityPost['tag']) ?? 'cleanup_win',
        reportId: nullable<string>(r.cleanup_task_id),
        likesCount: Number(r.likes_count ?? 0),
        likedByUserIds: [],
        createdAt: iso(r.created_at),
      }));
    } catch (e) {
      databaseError(e);
    }
  }

  async saveCommunityPost(post: CommunityPost): Promise<CommunityPost> {
    try {
      const r = one(
        await this.mutate<Row[]>(
          'social_posts',
          'POST',
          {
            id: post.id,
            author_id: post.authorId,
            author_name: post.authorName,
            author_role: post.authorRole,
            title: post.title,
            body: post.body,
            tag: post.tag,
            likes_count: post.likesCount,
            cleanup_task_id: post.reportId,
          },
          { on_conflict: 'id' },
        ),
        'social post',
      );
      return { ...post, id: String(r.id) };
    } catch (e) {
      databaseError(e);
    }
  }

  async listSponsorshipCampaigns(): Promise<SponsorshipCampaign[]> {
    try {
      const rows = await this.q<Row[]>('sponsorship_campaigns', { select: '*', order: 'created_at.desc' });
      return rows.map((r) => ({
        id: String(r.id),
        sponsorName: String(r.sponsor_name ?? 'CSR Partner'),
        title: String(r.title),
        description: String(r.description ?? ''),
        neighbourhoodLabel: String(r.neighbourhood_label ?? 'Citywide'),
        budgetAmount: Number(r.budget_amount),
        currency: String(r.currency ?? 'INR'),
        status: r.status as SponsorshipCampaign['status'],
        startsAt: iso(r.starts_at),
        endsAt: iso(r.ends_at),
        fundedCleanupsTarget: Number(r.funded_cleanups_target ?? 25),
        fundedCleanupsCompleted: Number(r.funded_cleanups_completed ?? 0),
      }));
    } catch (e) {
      databaseError(e);
    }
  }

  async saveSponsorshipCampaign(campaign: SponsorshipCampaign): Promise<SponsorshipCampaign> {
    try {
      const r = one(
        await this.mutate<Row[]>(
          'sponsorship_campaigns',
          'POST',
          {
            id: campaign.id,
            sponsor_name: campaign.sponsorName,
            title: campaign.title,
            description: campaign.description,
            neighbourhood_label: campaign.neighbourhoodLabel,
            budget_amount: campaign.budgetAmount,
            currency: campaign.currency,
            status: campaign.status,
            starts_at: campaign.startsAt,
            ends_at: campaign.endsAt,
            funded_cleanups_target: campaign.fundedCleanupsTarget,
            funded_cleanups_completed: campaign.fundedCleanupsCompleted,
          },
          { on_conflict: 'id' },
        ),
        'sponsorship campaign',
      );
      return { ...campaign, id: String(r.id) };
    } catch (e) {
      databaseError(e);
    }
  }

  async createNotification(value: NotificationItem) {
    try {
      const r = one(await this.mutate<Row[]>('notifications', 'POST', snake(value)), 'notification');
      return { ...value, id: String(r.id) };
    } catch (e) {
      databaseError(e);
    }
  }

  async listNotificationsByUser(userId: string) {
    try {
      const rows = await this.q<Row[]>('notifications', { select: '*', user_id: `eq.${userId}`, order: 'created_at.desc' });
      return rows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        notificationType: String(r.notification_type),
        title: String(r.title),
        body: String(r.body),
        channel: r.channel as NotificationItem['channel'],
        referenceType: nullable<string>(r.reference_type),
        referenceId: nullable<string>(r.reference_id),
        isRead: Boolean(r.is_read),
        readAt: nullable<string>(r.read_at),
        createdAt: iso(r.created_at),
      }));
    } catch (e) {
      databaseError(e);
    }
  }

  async markNotificationRead(id: string, userId: string) {
    try {
      const rows = await this.mutate<Row[]>(
        'notifications',
        'PATCH',
        { is_read: true, read_at: new Date().toISOString() },
        { id: `eq.${id}`, user_id: `eq.${userId}` },
      );
      return rows[0] ? (await this.listNotificationsByUser(userId)).find((n) => n.id === id) ?? null : null;
    } catch (e) {
      databaseError(e);
    }
  }

  async appendAuditLog(value: AuditLogEntry) {
    try {
      await this.mutate<Row[]>('audit_logs', 'POST', snake(value));
    } catch (e) {
      databaseError(e);
    }
  }

  async listAuditLogs() {
    try {
      const rows = await this.q<Row[]>('audit_logs', { select: '*', order: 'created_at.desc' });
      return rows.map((r) => ({
        id: String(r.id),
        actorId: nullable<string>(r.actor_id),
        actorRole: nullable<AuditLogEntry['actorRole']>(r.actor_role),
        action: String(r.action),
        entityType: String(r.entity_type),
        entityId: nullable<string>(r.entity_id),
        metadata: (r.metadata ?? {}) as Record<string, unknown>,
        createdAt: iso(r.created_at),
      }));
    } catch (e) {
      databaseError(e);
    }
  }
}
