import { randomUUID } from 'node:crypto';
import {
  BADGE_DEFINITIONS,
  DEFAULT_REWARD_RULES,
  type RewardRuleConfig,
} from '../../shared/constants/reward-rules.ts';
import type { CleanSpotRepository } from '../database/repository.ts';
import type {
  BadgeProgress,
  CleanupTask,
  LeaderboardEntry,
  PointsLedgerEntry,
  Report,
  RewardTransaction,
} from '../../shared/types/domain.ts';
import type { NotificationService } from './notification-service.ts';

export class RewardsService {
  private readonly repo: CleanSpotRepository;
  private readonly rules: RewardRuleConfig;
  private readonly notifications: NotificationService;

  constructor(
    repo: CleanSpotRepository,
    notifications: NotificationService,
    rules: RewardRuleConfig = DEFAULT_REWARD_RULES,
  ) {
    this.repo = repo;
    this.notifications = notifications;
    this.rules = rules;
  }

  /**
   * Credits points ONLY after a cleanup has been verified & approved.
   * Uses idempotency keys so duplicate requests never double-credit.
   */
  async creditVerifiedCleanupRewards(params: {
    task: CleanupTask;
    report: Report;
    cleanerUserId: string;
    verifierUserId: string;
  }): Promise<{ cleanerEntry: PointsLedgerEntry; reporterEntry: PointsLedgerEntry | null }> {
    const basePoints =
      params.task.pointsReward > 0
        ? params.task.pointsReward
        : this.rules.verifiedCleanupBasePoints[params.report.severity];

    const cleanerKey = `cleanup_verified:${params.task.id}:${params.cleanerUserId}`;
    const cleanerEntry = await this.repo.creditPointsAtomic({
      userId: params.cleanerUserId,
      txType: 'verified_cleanup_credit',
      pointsDelta: basePoints,
      referenceType: 'cleanup_task',
      referenceId: params.task.id,
      idempotencyKey: cleanerKey,
      reason: `Verified cleanup completed for report ${params.report.id}`,
      actorId: params.verifierUserId,
    });

    await this.notifications.notifyUser({
      userId: params.cleanerUserId,
      notificationType: 'reward_credited',
      title: 'Cleanup verified — points credited',
      body: `You earned ${basePoints} points for verified cleanup of ${params.report.wasteCategory.replace(/_/g, ' ')}.`,
      referenceType: 'points_ledger',
      referenceId: cleanerEntry.id,
    });

    // Reward reporter modestly ONLY after verified environmental improvement (never for unverified complaints)
    let reporterEntry: PointsLedgerEntry | null = null;
    if (params.report.reporterId !== params.cleanerUserId && this.rules.verifiedReportPoints > 0) {
      const reporterKey = `report_verified_impact:${params.report.id}:${params.report.reporterId}`;
      reporterEntry = await this.repo.creditPointsAtomic({
        userId: params.report.reporterId,
        txType: 'verified_report_credit',
        pointsDelta: this.rules.verifiedReportPoints,
        referenceType: 'report',
        referenceId: params.report.id,
        idempotencyKey: reporterKey,
        reason: `Verified environmental improvement from your report ${params.report.id}`,
        actorId: params.verifierUserId,
      });

      await this.notifications.notifyUser({
        userId: params.report.reporterId,
        notificationType: 'reward_credited',
        title: 'Reported hotspot cleaned',
        body: `Your reported site was cleaned and verified. You earned ${this.rules.verifiedReportPoints} community points.`,
        referenceType: 'points_ledger',
        referenceId: reporterEntry.id,
      });
    }

    await this.repo.appendAuditLog({
      id: randomUUID(),
      actorId: params.verifierUserId,
      actorRole: null,
      action: 'REWARD_CREDITED_FOR_VERIFIED_CLEANUP',
      entityType: 'cleanup_task',
      entityId: params.task.id,
      metadata: {
        cleanerUserId: params.cleanerUserId,
        cleanerPoints: basePoints,
        reporterId: params.report.reporterId,
        reporterPoints: reporterEntry?.pointsDelta ?? 0,
      },
      createdAt: new Date().toISOString(),
    });

    return { cleanerEntry, reporterEntry };
  }

  async redeemPoints(params: {
    userId: string;
    rewardId: string;
    rewardTitle: string;
    pointsCost: number;
    requestId: string;
  }): Promise<PointsLedgerEntry> {
    if (params.pointsCost <= 0) {
      throw new Error('VALIDATION_ERROR: Reward points cost must be positive.');
    }

    return this.repo.creditPointsAtomic({
      userId: params.userId,
      txType: 'redemption_debit',
      pointsDelta: -params.pointsCost,
      referenceType: 'reward',
      referenceId: params.rewardId,
      idempotencyKey: `redeem:${params.userId}:${params.rewardId}:${params.requestId}`,
      reason: `Redeemed reward: ${params.rewardTitle}`,
      actorId: params.userId,
    });
  }

  async getWalletSummary(userId: string): Promise<{
    balance: number;
    verifiedCleanupsCount: number;
    ledger: PointsLedgerEntry[];
    transactions: RewardTransaction[];
    badges: BadgeProgress[];
  }> {
    const profile = await this.repo.getProfileById(userId);
    if (!profile) throw new Error('NOT_FOUND: User profile not found.');
    const [ledger, transactions, badges] = await Promise.all([
      this.repo.listLedgerByUser(userId),
      this.repo.listRewardTransactionsByUser(userId),
      this.getBadgeProgress(userId),
    ]);
    return {
      balance: profile.pointsBalance,
      verifiedCleanupsCount: profile.verifiedCleanupsCount,
      ledger,
      transactions,
      badges,
    };
  }

  async redeemCatalogItem(params: {
    userId: string;
    rewardId: string;
    requestId: string;
  }): Promise<{ ledgerEntry: PointsLedgerEntry; transaction: RewardTransaction }> {
    const catalog = await this.repo.listRewardsCatalog();
    const reward = catalog.find((item) => item.id === params.rewardId && item.isActive);
    if (!reward) {
      throw new Error('NOT_FOUND: Active reward catalog item not found.');
    }
    if (reward.stockRemaining <= 0) {
      throw new Error('CONFLICT: Reward item is out of stock.');
    }

    const ledgerEntry = await this.redeemPoints({
      userId: params.userId,
      rewardId: reward.id,
      rewardTitle: reward.title,
      pointsCost: reward.pointsCost,
      requestId: params.requestId,
    });

    reward.stockRemaining -= 1;
    await this.repo.saveRewardCatalogItem(reward);

    const now = new Date().toISOString();
    const transaction = await this.repo.createRewardTransaction({
      id: randomUUID(),
      userId: params.userId,
      rewardId: reward.id,
      ledgerEntryId: ledgerEntry.id,
      pointsSpent: reward.pointsCost,
      redemptionCode: `CS-RWD-${randomUUID().slice(0, 8).toUpperCase()}`,
      status: 'issued',
      createdAt: now,
      updatedAt: now,
    });

    await this.notifications.notifyUser({
      userId: params.userId,
      notificationType: 'reward_redeemed',
      title: `Reward redeemed: ${reward.title}`,
      body: `Redemption code ${transaction.redemptionCode} issued for ${reward.pointsCost} EcoPoints.`,
      referenceType: 'reward_transaction',
      referenceId: transaction.id,
    });

    return { ledgerEntry, transaction };
  }

  async getBadgeProgress(userId: string): Promise<BadgeProgress[]> {
    const profile = await this.repo.getProfileById(userId);
    if (!profile) throw new Error('NOT_FOUND: User profile not found.');

    const adopted = await this.repo.listAdoptedLocations();
    const adoptedCount = adopted.filter((a) => a.adopterUserId === userId).length;
    const reports = await this.repo.listReports();
    const tasks = await this.repo.listCleanupTasks();
    const plasticReportIds = new Set(reports.filter((r) => r.wasteCategory === 'plastic_waste').map((r) => r.id));
    const plasticCleanups = tasks.filter(
      (t) => t.claimedByUserId === userId && t.status === 'approved' && plasticReportIds.has(t.reportId),
    ).length;

    return BADGE_DEFINITIONS.map((def) => {
      let progress = profile.verifiedCleanupsCount;
      if (def.code === 'plastic_warrior') progress = plasticCleanups;
      if (def.code === 'adopt_street_champion') progress = adoptedCount;
      if (def.code === 'streak_7') progress = Math.min(7, profile.verifiedCleanupsCount > 0 ? profile.verifiedCleanupsCount + 2 : 0);

      return {
        code: def.code,
        name: def.name,
        description: `Reach ${def.threshold} milestone to unlock ${def.name}.`,
        threshold: def.threshold,
        progress: Math.min(def.threshold, progress),
        earned: progress >= def.threshold,
      };
    });
  }

  async getLeaderboard(): Promise<LeaderboardEntry[]> {
    const profiles = await this.repo.listProfiles();
    return profiles
      .filter((p) => !p.isSuspended && (p.verifiedCleanupsCount > 0 || p.pointsBalance > 0))
      .sort((a, b) => b.verifiedCleanupsCount - a.verifiedCleanupsCount || b.pointsBalance - a.pointsBalance)
      .slice(0, 15)
      .map((p) => ({
        userId: p.id,
        displayName: p.displayName,
        primaryRole: p.primaryRole,
        pointsBalance: p.pointsBalance,
        verifiedCleanupsCount: p.verifiedCleanupsCount,
      }));
  }
}
