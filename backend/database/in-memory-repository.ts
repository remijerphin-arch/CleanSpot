import { randomUUID } from 'node:crypto';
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
  RewardCatalogItem,
  RewardTransaction,
  Profile,
  Report,
  ReportAiResult,
  ReportImage,
  ReportStatusHistoryEntry,
  SponsorshipCampaign,
} from '../../shared/types/domain.ts';
import type { CleanSpotRepository } from './repository.ts';

export class InMemoryCleanSpotRepository implements CleanSpotRepository {
  protected profiles = new Map<string, Profile>();
  protected credentials = new Map<string, AuthCredentialRecord>();
  protected otpChallenges: OtpChallengeRecord[] = [];
  protected reports = new Map<string, Report>();
  protected reportImages = new Map<string, ReportImage[]>();
  protected reportAiResults = new Map<string, ReportAiResult[]>();
  protected statusHistory: ReportStatusHistoryEntry[] = [];
  protected hotspots = new Map<string, Hotspot>();
  protected cleanupTasks = new Map<string, CleanupTask>();
  protected cleanupEvidence = new Map<string, CleanupEvidence[]>();
  protected verifications = new Map<string, CleanupVerification[]>();
  protected ledgerEntries: PointsLedgerEntry[] = [];
  protected idempotencyIndex = new Map<string, PointsLedgerEntry>();
  protected rewardCatalog = new Map<string, RewardCatalogItem>();
  protected rewardTransactions: RewardTransaction[] = [];
  protected events = new Map<string, CleanupEvent>();
  protected adoptedLocations = new Map<string, AdoptedLocation>();
  protected communityPosts = new Map<string, CommunityPost>();
  protected sponsorshipCampaigns = new Map<string, SponsorshipCampaign>();
  protected notifications: NotificationItem[] = [];
  protected auditLogs: AuditLogEntry[] = [];

  async getProfileById(userId: string): Promise<Profile | null> {
    return this.profiles.get(userId) ?? null;
  }

  async getProfileByEmail(email: string): Promise<Profile | null> {
    const normalized = email.trim().toLowerCase();
    for (const p of this.profiles.values()) {
      if (p.email?.trim().toLowerCase() === normalized) return structuredClone(p);
    }
    return null;
  }

  async getProfileByUsername(username: string): Promise<Profile | null> {
    const normalized = username.trim().toLowerCase();
    for (const p of this.profiles.values()) {
      if (p.username?.trim().toLowerCase() === normalized) return structuredClone(p);
    }
    return null;
  }

  async listProfiles(): Promise<Profile[]> {
    return Array.from(this.profiles.values()).map((p) => structuredClone(p));
  }

  async saveProfile(profile: Profile): Promise<Profile> {
    this.profiles.set(profile.id, structuredClone(profile));
    return structuredClone(profile);
  }

  async getAuthCredentialsByUserId(userId: string): Promise<AuthCredentialRecord | null> {
    const rec = this.credentials.get(userId);
    return rec ? structuredClone(rec) : null;
  }

  async saveAuthCredentials(record: AuthCredentialRecord): Promise<void> {
    this.credentials.set(record.userId, structuredClone(record));
  }

  async saveOtpChallenge(challenge: OtpChallengeRecord): Promise<void> {
    this.otpChallenges = this.otpChallenges.filter(
      (c) => !(c.email === challenge.email && c.purpose === challenge.purpose && c.id !== challenge.id),
    );
    this.otpChallenges.push(structuredClone(challenge));
  }

  async getLatestOtpChallenge(
    email: string,
    purpose: OtpChallengeRecord['purpose'],
  ): Promise<OtpChallengeRecord | null> {
    const normalized = email.trim().toLowerCase();
    const matches = this.otpChallenges
      .filter((c) => c.email === normalized && c.purpose === purpose)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return matches[0] ? structuredClone(matches[0]) : null;
  }

  async deleteOtpChallenges(email: string, purpose: OtpChallengeRecord['purpose']): Promise<void> {
    const normalized = email.trim().toLowerCase();
    this.otpChallenges = this.otpChallenges.filter(
      (c) => !(c.email === normalized && c.purpose === purpose),
    );
  }

  async createReport(
    report: Report,
    images: ReportImage[],
    aiResult: ReportAiResult,
  ): Promise<Report> {
    this.reports.set(report.id, structuredClone(report));
    this.reportImages.set(report.id, structuredClone(images));
    this.reportAiResults.set(report.id, [structuredClone(aiResult)]);
    return this.hydrateReport(report);
  }

  private hydrateReport(r: Report): Report {
    return {
      ...structuredClone(r),
      images: structuredClone(this.reportImages.get(r.id) ?? []),
      aiResults: structuredClone(this.reportAiResults.get(r.id) ?? []),
    };
  }

  async getReportById(reportId: string): Promise<Report | null> {
    const r = this.reports.get(reportId);
    return r ? this.hydrateReport(r) : null;
  }

  async listReports(filter?: { status?: ReportStatus; reporterId?: string }): Promise<Report[]> {
    const out: Report[] = [];
    for (const r of this.reports.values()) {
      if (filter?.status && r.status !== filter.status) continue;
      if (filter?.reporterId && r.reporterId !== filter.reporterId) continue;
      out.push(this.hydrateReport(r));
    }
    return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async updateReport(report: Report): Promise<Report> {
    const updated = { ...structuredClone(report), updatedAt: new Date().toISOString() };
    this.reports.set(report.id, updated);
    return this.hydrateReport(updated);
  }

  async addReportStatusHistory(entry: {
    reportId: string;
    fromStatus: ReportStatus | null;
    toStatus: ReportStatus;
    changedBy: string | null;
    reason: string;
  }): Promise<void> {
    this.statusHistory.push({
      id: randomUUID(),
      ...entry,
      createdAt: new Date().toISOString(),
    });
  }

  async listReportStatusHistory(reportId: string): Promise<ReportStatusHistoryEntry[]> {
    return this.statusHistory
      .filter((h) => h.reportId === reportId)
      .map((h) => structuredClone(h))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async getKnownReportImageHashes(): Promise<Set<string>> {
    const set = new Set<string>();
    for (const imgs of this.reportImages.values()) {
      for (const im of imgs) set.add(im.sha256Hash.toLowerCase());
    }
    return set;
  }

  async countUserReportsSince(userId: string, sinceIso: string): Promise<number> {
    let count = 0;
    for (const r of this.reports.values()) {
      if (r.reporterId === userId && r.createdAt >= sinceIso) count++;
    }
    return count;
  }

  async listHotspots(): Promise<Hotspot[]> {
    return Array.from(this.hotspots.values()).map((h) => structuredClone(h));
  }

  async saveHotspot(hotspot: Hotspot): Promise<Hotspot> {
    this.hotspots.set(hotspot.id, structuredClone(hotspot));
    return structuredClone(hotspot);
  }

  async createCleanupTask(task: CleanupTask): Promise<CleanupTask> {
    this.cleanupTasks.set(task.id, structuredClone(task));
    return structuredClone(task);
  }

  async getCleanupTaskById(taskId: string): Promise<CleanupTask | null> {
    const t = this.cleanupTasks.get(taskId);
    return t ? structuredClone(t) : null;
  }

  async getCleanupTaskByReportId(reportId: string): Promise<CleanupTask | null> {
    for (const t of this.cleanupTasks.values()) {
      if (t.reportId === reportId) return structuredClone(t);
    }
    return null;
  }

  async listCleanupTasks(filter?: { status?: CleanupTask['status'] }): Promise<CleanupTask[]> {
    const out: CleanupTask[] = [];
    for (const t of this.cleanupTasks.values()) {
      if (filter?.status && t.status !== filter.status) continue;
      out.push(structuredClone(t));
    }
    return out;
  }

  async claimCleanupTaskAtomic(params: {
    taskId: string;
    userId: string;
    teamId?: string | null;
    ngoId?: string | null;
  }): Promise<CleanupTask> {
    const existing = this.cleanupTasks.get(params.taskId);
    if (!existing) {
      throw new Error('NOT_FOUND: Cleanup task not found.');
    }
    if (existing.status !== 'open') {
      throw new Error(`CONFLICT: Cleanup task is already ${existing.status}.`);
    }
    const updated: CleanupTask = {
      ...existing,
      status: 'claimed',
      claimedByUserId: params.userId,
      claimedByTeamId: params.teamId ?? null,
      claimedByNgoId: params.ngoId ?? null,
      claimedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.cleanupTasks.set(updated.id, updated);
    const report = this.reports.get(updated.reportId);
    if (report?.status === 'OPEN_FOR_CLEANUP') {
      report.status = 'CLAIMED';
      report.updatedAt = new Date().toISOString();
      this.reports.set(report.id, report);
      this.statusHistory.push({
        id: randomUUID(), reportId: report.id, fromStatus: 'OPEN_FOR_CLEANUP', toStatus: 'CLAIMED',
        changedBy: params.userId, reason: 'Cleanup task claimed', createdAt: new Date().toISOString(),
      });
    }
    return structuredClone(updated);
  }

  async updateCleanupTask(task: CleanupTask): Promise<CleanupTask> {
    const updated = { ...structuredClone(task), updatedAt: new Date().toISOString() };
    this.cleanupTasks.set(task.id, updated);
    return structuredClone(updated);
  }

  async addCleanupEvidence(items: CleanupEvidence[]): Promise<CleanupEvidence[]> {
    for (const item of items) {
      const list = this.cleanupEvidence.get(item.taskId) ?? [];
      list.push(structuredClone(item));
      this.cleanupEvidence.set(item.taskId, list);
    }
    return structuredClone(items);
  }

  async listCleanupEvidenceByTask(taskId: string): Promise<CleanupEvidence[]> {
    return structuredClone(this.cleanupEvidence.get(taskId) ?? []);
  }

  async getKnownEvidenceHashes(): Promise<Set<string>> {
    const set = new Set<string>();
    for (const list of this.cleanupEvidence.values()) {
      for (const e of list) set.add(e.sha256Hash.toLowerCase());
    }
    return set;
  }

  async saveCleanupVerification(verification: CleanupVerification): Promise<CleanupVerification> {
    const list = this.verifications.get(verification.taskId) ?? [];
    list.push(structuredClone(verification));
    this.verifications.set(verification.taskId, list);
    return structuredClone(verification);
  }

  async getLatestVerificationByTask(taskId: string): Promise<CleanupVerification | null> {
    const list = this.verifications.get(taskId) ?? [];
    const last = list[list.length - 1];
    return last ? structuredClone(last) : null;
  }

  async creditPointsAtomic(params: {
    userId: string;
    txType: PointsLedgerEntry['txType'];
    pointsDelta: number;
    referenceType: string;
    referenceId: string | null;
    idempotencyKey: string;
    reason: string;
    actorId: string | null;
  }): Promise<PointsLedgerEntry> {
    const existing = this.idempotencyIndex.get(params.idempotencyKey);
    if (existing) {
      return structuredClone(existing);
    }

    const profile = this.profiles.get(params.userId);
    if (!profile) {
      throw new Error('NOT_FOUND: Profile not found.');
    }

    const nextBalance = profile.pointsBalance + params.pointsDelta;
    if (nextBalance < 0) {
      throw new Error('VALIDATION_ERROR: Insufficient points balance.');
    }

    profile.pointsBalance = nextBalance;
    if (params.txType === 'verified_cleanup_credit') {
      profile.verifiedCleanupsCount += 1;
    }
    profile.updatedAt = new Date().toISOString();
    this.profiles.set(profile.id, profile);

    const entry: PointsLedgerEntry = {
      id: randomUUID(),
      userId: params.userId,
      txType: params.txType,
      pointsDelta: params.pointsDelta,
      balanceAfter: nextBalance,
      referenceType: params.referenceType,
      referenceId: params.referenceId,
      idempotencyKey: params.idempotencyKey,
      reason: params.reason,
      createdBy: params.actorId,
      createdAt: new Date().toISOString(),
    };

    this.ledgerEntries.push(entry);
    this.idempotencyIndex.set(params.idempotencyKey, entry);
    return structuredClone(entry);
  }

  async listLedgerByUser(userId: string): Promise<PointsLedgerEntry[]> {
    return this.ledgerEntries
      .filter((e) => e.userId === userId)
      .map((e) => structuredClone(e))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async createRewardTransaction(transaction: RewardTransaction): Promise<RewardTransaction> {
    this.rewardTransactions.push(structuredClone(transaction));
    return structuredClone(transaction);
  }

  async listRewardTransactionsByUser(userId: string): Promise<RewardTransaction[]> {
    return this.rewardTransactions
      .filter((transaction) => transaction.userId === userId)
      .map((transaction) => structuredClone(transaction))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async listRewardsCatalog(): Promise<RewardCatalogItem[]> {
    return Array.from(this.rewardCatalog.values()).map((r) => structuredClone(r));
  }

  async saveRewardCatalogItem(item: RewardCatalogItem): Promise<RewardCatalogItem> {
    this.rewardCatalog.set(item.id, structuredClone(item));
    return structuredClone(item);
  }

  async listEvents(): Promise<CleanupEvent[]> {
    return Array.from(this.events.values())
      .map((e) => structuredClone(e))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }

  async saveEvent(event: CleanupEvent): Promise<CleanupEvent> {
    this.events.set(event.id, structuredClone(event));
    return structuredClone(event);
  }

  async listAdoptedLocations(): Promise<AdoptedLocation[]> {
    return Array.from(this.adoptedLocations.values())
      .map((l) => structuredClone(l))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async saveAdoptedLocation(item: AdoptedLocation): Promise<AdoptedLocation> {
    this.adoptedLocations.set(item.id, structuredClone(item));
    return structuredClone(item);
  }

  async listCommunityPosts(): Promise<CommunityPost[]> {
    return Array.from(this.communityPosts.values())
      .map((p) => structuredClone(p))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async saveCommunityPost(post: CommunityPost): Promise<CommunityPost> {
    this.communityPosts.set(post.id, structuredClone(post));
    return structuredClone(post);
  }

  async listSponsorshipCampaigns(): Promise<SponsorshipCampaign[]> {
    return Array.from(this.sponsorshipCampaigns.values()).map((c) => structuredClone(c));
  }

  async saveSponsorshipCampaign(campaign: SponsorshipCampaign): Promise<SponsorshipCampaign> {
    this.sponsorshipCampaigns.set(campaign.id, structuredClone(campaign));
    return structuredClone(campaign);
  }

  async createNotification(item: NotificationItem): Promise<NotificationItem> {
    this.notifications.push(structuredClone(item));
    return structuredClone(item);
  }

  async listNotificationsByUser(userId: string): Promise<NotificationItem[]> {
    return this.notifications
      .filter((n) => n.userId === userId)
      .map((n) => structuredClone(n))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async markNotificationRead(notificationId: string, userId: string): Promise<NotificationItem | null> {
    const n = this.notifications.find((item) => item.id === notificationId && item.userId === userId);
    if (!n) return null;
    n.isRead = true;
    n.readAt = new Date().toISOString();
    return structuredClone(n);
  }

  async appendAuditLog(entry: AuditLogEntry): Promise<void> {
    this.auditLogs.push(structuredClone(entry));
  }

  async listAuditLogs(): Promise<AuditLogEntry[]> {
    return this.auditLogs.map((a) => structuredClone(a));
  }
}
