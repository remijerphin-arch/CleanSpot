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

export interface CleanSpotRepository {
  /** Returns a request-scoped repository evaluated under the supplied user JWT. */
  forAccessToken?(accessToken: string): CleanSpotRepository;
  // Profiles & Auth Credentials
  getProfileById(userId: string): Promise<Profile | null>;
  getProfileByEmail(email: string): Promise<Profile | null>;
  getProfileByUsername(username: string): Promise<Profile | null>;
  listProfiles(): Promise<Profile[]>;
  saveProfile(profile: Profile): Promise<Profile>;
  getAuthCredentialsByUserId(userId: string): Promise<AuthCredentialRecord | null>;
  saveAuthCredentials(record: AuthCredentialRecord): Promise<void>;
  saveOtpChallenge(challenge: OtpChallengeRecord): Promise<void>;
  getLatestOtpChallenge(
    email: string,
    purpose: OtpChallengeRecord['purpose'],
  ): Promise<OtpChallengeRecord | null>;
  deleteOtpChallenges(email: string, purpose: OtpChallengeRecord['purpose']): Promise<void>;

  // Reports & Images & AI
  createReport(
    report: Report,
    images: ReportImage[],
    aiResult: ReportAiResult,
  ): Promise<Report>;
  getReportById(reportId: string): Promise<Report | null>;
  listReports(filter?: { status?: ReportStatus; reporterId?: string }): Promise<Report[]>;
  updateReport(report: Report): Promise<Report>;
  addReportStatusHistory(entry: {
    reportId: string;
    fromStatus: ReportStatus | null;
    toStatus: ReportStatus;
    changedBy: string | null;
    reason: string;
  }): Promise<void>;
  listReportStatusHistory(reportId: string): Promise<ReportStatusHistoryEntry[]>;
  getKnownReportImageHashes(): Promise<Set<string>>;
  countUserReportsSince(userId: string, sinceIso: string): Promise<number>;

  // Hotspots
  listHotspots(): Promise<Hotspot[]>;
  saveHotspot(hotspot: Hotspot): Promise<Hotspot>;

  // Cleanups
  createCleanupTask(task: CleanupTask): Promise<CleanupTask>;
  getCleanupTaskById(taskId: string): Promise<CleanupTask | null>;
  getCleanupTaskByReportId(reportId: string): Promise<CleanupTask | null>;
  listCleanupTasks(filter?: { status?: CleanupTask['status'] }): Promise<CleanupTask[]>;
  claimCleanupTaskAtomic(params: {
    taskId: string;
    userId: string;
    teamId?: string | null;
    ngoId?: string | null;
  }): Promise<CleanupTask>;
  updateCleanupTask(task: CleanupTask): Promise<CleanupTask>;

  // Evidence & Verification
  addCleanupEvidence(items: CleanupEvidence[]): Promise<CleanupEvidence[]>;
  listCleanupEvidenceByTask(taskId: string): Promise<CleanupEvidence[]>;
  getKnownEvidenceHashes(): Promise<Set<string>>;
  saveCleanupVerification(verification: CleanupVerification): Promise<CleanupVerification>;
  getLatestVerificationByTask(taskId: string): Promise<CleanupVerification | null>;

  // Rewards & Ledger (append-only)
  creditPointsAtomic(params: {
    userId: string;
    txType: PointsLedgerEntry['txType'];
    pointsDelta: number;
    referenceType: string;
    referenceId: string | null;
    idempotencyKey: string;
    reason: string;
    actorId: string | null;
  }): Promise<PointsLedgerEntry>;
  listLedgerByUser(userId: string): Promise<PointsLedgerEntry[]>;
  listRewardsCatalog(): Promise<RewardCatalogItem[]>;
  saveRewardCatalogItem(item: RewardCatalogItem): Promise<RewardCatalogItem>;
  createRewardTransaction(transaction: RewardTransaction): Promise<RewardTransaction>;
  listRewardTransactionsByUser(userId: string): Promise<RewardTransaction[]>;

  // Community, Events, Adopt-a-Street, Campaigns
  listEvents(): Promise<CleanupEvent[]>;
  saveEvent(event: CleanupEvent): Promise<CleanupEvent>;
  listAdoptedLocations(): Promise<AdoptedLocation[]>;
  saveAdoptedLocation(item: AdoptedLocation): Promise<AdoptedLocation>;
  listCommunityPosts(): Promise<CommunityPost[]>;
  saveCommunityPost(post: CommunityPost): Promise<CommunityPost>;
  listSponsorshipCampaigns(): Promise<SponsorshipCampaign[]>;
  saveSponsorshipCampaign(campaign: SponsorshipCampaign): Promise<SponsorshipCampaign>;

  // Notifications & Audit
  createNotification(item: NotificationItem): Promise<NotificationItem>;
  listNotificationsByUser(userId: string): Promise<NotificationItem[]>;
  markNotificationRead(notificationId: string, userId: string): Promise<NotificationItem | null>;
  appendAuditLog(entry: AuditLogEntry): Promise<void>;
  listAuditLogs(): Promise<AuditLogEntry[]>;
}
