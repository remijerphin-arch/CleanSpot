import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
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
import { InMemoryCleanSpotRepository } from './in-memory-repository.ts';

interface PersistedSnapshot {
  profiles: Profile[];
  credentials: AuthCredentialRecord[];
  otpChallenges: OtpChallengeRecord[];
  reports: Report[];
  reportImages: Array<[string, ReportImage[]]>;
  reportAiResults: Array<[string, ReportAiResult[]]>;
  statusHistory: ReportStatusHistoryEntry[];
  hotspots: Hotspot[];
  cleanupTasks: CleanupTask[];
  cleanupEvidence: Array<[string, CleanupEvidence[]]>;
  verifications: Array<[string, CleanupVerification[]]>;
  ledgerEntries: PointsLedgerEntry[];
  rewardCatalog: RewardCatalogItem[];
  rewardTransactions: RewardTransaction[];
  events: CleanupEvent[];
  adoptedLocations: AdoptedLocation[];
  communityPosts: CommunityPost[];
  sponsorshipCampaigns: SponsorshipCampaign[];
  notifications: NotificationItem[];
  auditLogs: AuditLogEntry[];
}

/**
 * Local JSON-backed repository for single-node / local development persistence.
 * Starts completely empty (no fake reports or fake users) and persists real state across restarts.
 */
export class LocalFileCleanSpotRepository extends InMemoryCleanSpotRepository {
  private readonly filePath: string;

  constructor(filePath: string) {
    super();
    this.filePath = filePath;
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    if (!existsSync(this.filePath)) return;
    try {
      const raw = readFileSync(this.filePath, 'utf8');
      const data = JSON.parse(raw) as Partial<PersistedSnapshot>;
      for (const p of data.profiles ?? []) this.profiles.set(p.id, p);
      for (const c of data.credentials ?? []) this.credentials.set(c.userId, c);
      this.otpChallenges = data.otpChallenges ?? [];
      for (const r of data.reports ?? []) this.reports.set(r.id, r);
      for (const [k, v] of data.reportImages ?? []) this.reportImages.set(k, v);
      for (const [k, v] of data.reportAiResults ?? []) this.reportAiResults.set(k, v);
      this.statusHistory = data.statusHistory ?? [];
      for (const h of data.hotspots ?? []) this.hotspots.set(h.id, h);
      for (const t of data.cleanupTasks ?? []) this.cleanupTasks.set(t.id, t);
      for (const [k, v] of data.cleanupEvidence ?? []) this.cleanupEvidence.set(k, v);
      for (const [k, v] of data.verifications ?? []) this.verifications.set(k, v);
      this.ledgerEntries = data.ledgerEntries ?? [];
      for (const entry of this.ledgerEntries) {
        this.idempotencyIndex.set(entry.idempotencyKey, entry);
      }
      for (const r of data.rewardCatalog ?? []) this.rewardCatalog.set(r.id, r);
      this.rewardTransactions = data.rewardTransactions ?? [];
      for (const e of data.events ?? []) this.events.set(e.id, e);
      for (const a of data.adoptedLocations ?? []) this.adoptedLocations.set(a.id, a);
      for (const p of data.communityPosts ?? []) this.communityPosts.set(p.id, p);
      for (const s of data.sponsorshipCampaigns ?? []) this.sponsorshipCampaigns.set(s.id, s);
      this.notifications = data.notifications ?? [];
      this.auditLogs = data.auditLogs ?? [];
    } catch (err) {
      console.warn('[CleanSpot] Failed to load local state file; starting clean:', err);
    }
  }

  private flushToDisk(): void {
    mkdirSync(dirname(this.filePath), { recursive: true });
    const snapshot: PersistedSnapshot = {
      profiles: Array.from(this.profiles.values()),
      credentials: Array.from(this.credentials.values()),
      otpChallenges: this.otpChallenges,
      reports: Array.from(this.reports.values()),
      reportImages: Array.from(this.reportImages.entries()),
      reportAiResults: Array.from(this.reportAiResults.entries()),
      statusHistory: this.statusHistory,
      hotspots: Array.from(this.hotspots.values()),
      cleanupTasks: Array.from(this.cleanupTasks.values()),
      cleanupEvidence: Array.from(this.cleanupEvidence.entries()),
      verifications: Array.from(this.verifications.entries()),
      ledgerEntries: this.ledgerEntries,
      rewardCatalog: Array.from(this.rewardCatalog.values()),
      rewardTransactions: this.rewardTransactions,
      events: Array.from(this.events.values()),
      adoptedLocations: Array.from(this.adoptedLocations.values()),
      communityPosts: Array.from(this.communityPosts.values()),
      sponsorshipCampaigns: Array.from(this.sponsorshipCampaigns.values()),
      notifications: this.notifications,
      auditLogs: this.auditLogs,
    };
    writeFileSync(this.filePath, JSON.stringify(snapshot, null, 2), 'utf8');
  }

  override async saveProfile(profile: Profile) {
    const out = await super.saveProfile(profile);
    this.flushToDisk();
    return out;
  }
  override async saveAuthCredentials(record: AuthCredentialRecord) {
    await super.saveAuthCredentials(record);
    this.flushToDisk();
  }
  override async saveOtpChallenge(challenge: OtpChallengeRecord) {
    await super.saveOtpChallenge(challenge);
    this.flushToDisk();
  }
  override async deleteOtpChallenges(email: string, purpose: OtpChallengeRecord['purpose']) {
    await super.deleteOtpChallenges(email, purpose);
    this.flushToDisk();
  }
  override async createReport(report: Report, images: ReportImage[], aiResult: ReportAiResult) {
    const out = await super.createReport(report, images, aiResult);
    this.flushToDisk();
    return out;
  }
  override async updateReport(report: Report) {
    const out = await super.updateReport(report);
    this.flushToDisk();
    return out;
  }
  override async addReportStatusHistory(entry: Parameters<InMemoryCleanSpotRepository['addReportStatusHistory']>[0]) {
    await super.addReportStatusHistory(entry);
    this.flushToDisk();
  }
  override async saveHotspot(hotspot: Hotspot) {
    const out = await super.saveHotspot(hotspot);
    this.flushToDisk();
    return out;
  }
  override async createCleanupTask(task: CleanupTask) {
    const out = await super.createCleanupTask(task);
    this.flushToDisk();
    return out;
  }
  override async claimCleanupTaskAtomic(params: Parameters<InMemoryCleanSpotRepository['claimCleanupTaskAtomic']>[0]) {
    const out = await super.claimCleanupTaskAtomic(params);
    this.flushToDisk();
    return out;
  }
  override async updateCleanupTask(task: CleanupTask) {
    const out = await super.updateCleanupTask(task);
    this.flushToDisk();
    return out;
  }
  override async addCleanupEvidence(items: CleanupEvidence[]) {
    const out = await super.addCleanupEvidence(items);
    this.flushToDisk();
    return out;
  }
  override async saveCleanupVerification(verification: CleanupVerification) {
    const out = await super.saveCleanupVerification(verification);
    this.flushToDisk();
    return out;
  }
  override async creditPointsAtomic(params: Parameters<InMemoryCleanSpotRepository['creditPointsAtomic']>[0]) {
    const out = await super.creditPointsAtomic(params);
    this.flushToDisk();
    return out;
  }
  override async saveRewardCatalogItem(item: RewardCatalogItem) {
    const out = await super.saveRewardCatalogItem(item);
    this.flushToDisk();
    return out;
  }
  override async createRewardTransaction(tx: RewardTransaction) {
    const out = await super.createRewardTransaction(tx);
    this.flushToDisk();
    return out;
  }
  override async saveEvent(event: CleanupEvent) {
    const out = await super.saveEvent(event);
    this.flushToDisk();
    return out;
  }
  override async saveAdoptedLocation(item: AdoptedLocation) {
    const out = await super.saveAdoptedLocation(item);
    this.flushToDisk();
    return out;
  }
  override async saveCommunityPost(post: CommunityPost) {
    const out = await super.saveCommunityPost(post);
    this.flushToDisk();
    return out;
  }
  override async saveSponsorshipCampaign(campaign: SponsorshipCampaign) {
    const out = await super.saveSponsorshipCampaign(campaign);
    this.flushToDisk();
    return out;
  }
  override async createNotification(item: NotificationItem) {
    const out = await super.createNotification(item);
    this.flushToDisk();
    return out;
  }
  override async markNotificationRead(notificationId: string, userId: string) {
    const out = await super.markNotificationRead(notificationId, userId);
    this.flushToDisk();
    return out;
  }
  override async appendAuditLog(entry: AuditLogEntry) {
    await super.appendAuditLog(entry);
    this.flushToDisk();
  }
}
