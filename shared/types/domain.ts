import type { ReportStatus, RoleKey } from '../constants/report-lifecycle.ts';
import type { HazardLevel, WasteCategory } from '../constants/waste-categories.ts';

export type ReportSeverity = 'low' | 'medium' | 'high' | 'critical';
export type SupportedLocale = 'en' | 'kn' | 'hi' | 'ta' | 'te' | 'ml';
export type OrgApprovalStatus = 'pending' | 'verified' | 'suspended' | 'rejected';

export interface Profile {
  id: string;
  email?: string | null;
  username?: string | null;
  fullName: string;
  displayName: string;
  avatarUrl: string | null;
  phone: string | null;
  dateOfBirth?: string | null;
  address?: string | null;
  onboardingComplete?: boolean;
  preferredLocale: SupportedLocale;
  homeLatitude: number | null;
  homeLongitude: number | null;
  primaryRole: RoleKey;
  roles: RoleKey[];
  isVerified: boolean;
  isSuspended: boolean;
  pointsBalance: number;
  verifiedCleanupsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AuthCredentialRecord {
  userId: string;
  email: string;
  username: string | null;
  passwordHash: string;
  salt: string;
  updatedAt: string;
}

export interface OtpChallengeRecord {
  id: string;
  email: string;
  purpose: 'user_login' | 'user_password_reset' | 'admin_password_reset';
  otpHash: string;
  expiresAt: string;
  attempts: number;
  createdAt: string;
}

export interface ReportImage {
  id: string;
  reportId: string;
  uploaderId: string;
  storagePath: string;
  mimeType: string;
  fileSizeBytes: number;
  widthPx: number | null;
  heightPx: number | null;
  sha256Hash: string;
  perceptualHash: string | null;
  exifLatitude: number | null;
  exifLongitude: number | null;
  capturedAt: string | null;
  createdAt: string;
}

export interface ReportAiResult {
  id: string;
  reportId: string;
  providerName: string;
  isConfigured: boolean;
  imageValidityPassed: boolean;
  manipulationRisk: 'low' | 'medium' | 'high' | 'unknown';
  syntheticClassification: 'likely_real' | 'uncertain' | 'likely_synthetic' | 'unverified';
  syntheticConfidence: number | null;
  wasteDetected: boolean | null;
  predictedCategory: WasteCategory | null;
  classificationConfidence: number | null;
  duplicateScore: number | null;
  duplicateCandidateReportId: string | null;
  reviewRecommendation: 'auto_pass' | 'human_review_required' | 'reject_candidate';
  rawMetadata: Record<string, unknown>;
  createdAt: string;
}

export interface Report {
  id: string;
  reporterId: string;
  neighbourhoodId: string | null;
  hotspotId: string | null;
  assignedAuthorityId: string | null;
  assignedNgoId: string | null;
  assignedTeamId: string | null;
  latitude: number;
  longitude: number;
  address: string;
  wasteCategory: WasteCategory;
  hazardLevel: HazardLevel;
  severity: ReportSeverity;
  description: string;
  status: ReportStatus;
  duplicateOfReportId: string | null;
  requiresHumanReview: boolean;
  escalatedToAuthority: boolean;
  verifiedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  images?: ReportImage[];
  aiResults?: ReportAiResult[];
}

export interface Hotspot {
  id: string;
  neighbourhoodId: string | null;
  centerLatitude: number;
  centerLongitude: number;
  radiusMeters: number;
  reportCount: number;
  reopenedCount: number;
  currentSeverity: ReportSeverity;
  isRecurring: boolean;
  lastReportedAt: string;
}

export type CleanupTaskStatus =
  | 'open'
  | 'claimed'
  | 'in_progress'
  | 'submitted'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'disputed'
  | 'cancelled';

export interface CleanupTask {
  id: string;
  reportId: string;
  title: string;
  instructions: string;
  safetyWarning: string;
  isExclusive: boolean;
  maxVolunteers: number;
  claimedByUserId: string | null;
  claimedByTeamId: string | null;
  claimedByNgoId: string | null;
  claimedAt: string | null;
  deadlineAt: string | null;
  status: CleanupTaskStatus;
  pointsReward: number;
  createdAt: string;
  updatedAt: string;
}

export interface CleanupEvidence {
  id: string;
  taskId: string;
  submittedBy: string;
  phase: 'before' | 'during' | 'after';
  mediaType: 'image' | 'video';
  storagePath: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256Hash: string;
  latitude: number | null;
  longitude: number | null;
  capturedAt: string | null;
  notes: string;
  createdAt: string;
}

export interface CleanupVerification {
  id: string;
  taskId: string;
  reportId: string;
  verifierId: string | null;
  aiSameLocation: boolean | null;
  aiWasteReduced: boolean | null;
  aiConfidence: number | null;
  evidenceReusedFlag: boolean;
  decision: 'pending' | 'approved' | 'rejected' | 'human_review_required';
  decisionNotes: string;
  certificateCode: string | null;
  verifiedAt: string | null;
  createdAt: string;
}

export type RewardTxType =
  | 'verified_cleanup_credit'
  | 'verified_report_credit'
  | 'streak_bonus'
  | 'challenge_bonus'
  | 'redemption_debit'
  | 'fraud_reversal'
  | 'admin_adjustment';

export interface PointsLedgerEntry {
  id: string;
  userId: string;
  txType: RewardTxType;
  pointsDelta: number;
  balanceAfter: number;
  referenceType: string;
  referenceId: string | null;
  idempotencyKey: string;
  reason: string;
  createdBy: string | null;
  createdAt: string;
}

export interface RewardTransaction {
  id: string;
  userId: string;
  rewardId: string;
  ledgerEntryId: string;
  pointsSpent: number;
  redemptionCode: string;
  status: 'issued' | 'redeemed' | 'cancelled' | 'reversed';
  createdAt: string;
  updatedAt: string;
}

export interface CleanlinessScoreBreakdown {
  baseScore: number;
  unresolvedPenalty: number;
  severityPenalty: number;
  reopenedPenalty: number;
  recurrencePenalty: number;
  resolutionSpeedBonus: number;
  participationBonus: number;
  explanation: string;
}

export interface CleanlinessScore {
  scopeType: 'location' | 'street' | 'neighbourhood' | 'city';
  scopeId: string | null;
  scopeLabel: string;
  score: number;
  totalReports: number;
  verifiedCleanups: number;
  unresolvedHotspots: number;
  reopenedReports: number;
  avgResolutionHours: number | null;
  formulaBreakdown: CleanlinessScoreBreakdown;
  computedAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  notificationType: string;
  title: string;
  body: string;
  channel: 'in_app' | 'email' | 'sms' | 'push';
  referenceType: string | null;
  referenceId: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string | null;
  actorRole: RoleKey | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface ReportStatusHistoryEntry {
  id: string;
  reportId: string;
  fromStatus: ReportStatus | null;
  toStatus: ReportStatus;
  changedBy: string | null;
  reason: string;
  createdAt: string;
}

export interface RewardCatalogItem {
  id: string;
  title: string;
  partnerName: string;
  category: 'transit' | 'eco_gear' | 'tree_planting' | 'compost' | 'voucher';
  pointsCost: number;
  stockRemaining: number;
  description: string;
  isActive: boolean;
}

export interface BadgeProgress {
  code: string;
  name: string;
  description: string;
  threshold: number;
  progress: number;
  earned: boolean;
}

export interface CleanupEvent {
  id: string;
  title: string;
  description: string;
  organizerNgoName: string;
  organizerUserId: string;
  address: string;
  latitude: number;
  longitude: number;
  startsAt: string;
  endsAt: string;
  volunteerCapacity: number;
  rsvpUserIds: string[];
  status: 'upcoming' | 'active' | 'completed' | 'cancelled';
  createdAt: string;
}

export interface AdoptedLocation {
  id: string;
  streetName: string;
  neighbourhood: string;
  adopterName: string;
  adopterUserId: string;
  adopterType: 'citizen' | 'volunteer_team' | 'ngo' | 'sponsor';
  latitude: number;
  longitude: number;
  inspectionIntervalDays: number;
  lastInspectedAt: string;
  cleanupsCompleted: number;
  status: 'active' | 'needs_inspection';
  createdAt: string;
}

export interface CommunityPost {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: RoleKey;
  title: string;
  body: string;
  tag: 'cleanup_win' | 'hotspot_alert' | 'event_recap' | 'zero_waste_tip';
  reportId: string | null;
  likesCount: number;
  likedByUserIds: string[];
  createdAt: string;
}

export interface SponsorshipCampaign {
  id: string;
  sponsorName: string;
  title: string;
  description: string;
  neighbourhoodLabel: string;
  budgetAmount: number;
  currency: string;
  status: 'pending_approval' | 'active' | 'completed' | 'paused';
  startsAt: string;
  endsAt: string;
  fundedCleanupsTarget: number;
  fundedCleanupsCompleted: number;
}

export interface LeaderboardEntry {
  userId: string;
  displayName: string;
  primaryRole: RoleKey;
  pointsBalance: number;
  verifiedCleanupsCount: number;
}
