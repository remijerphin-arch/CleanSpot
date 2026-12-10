import type { ReportSeverity } from '../types/domain.ts';

export interface RewardRuleConfig {
  verifiedReportPoints: number;
  verifiedCleanupBasePoints: Record<ReportSeverity, number>;
  streakBonus7Days: number;
  maxDailyReportsPerUser: number;
  maxDailyCleanupsRewardedPerUser: number;
  requireVerifiedCleanupForPrimaryRewards: boolean;
}

export const DEFAULT_REWARD_RULES: RewardRuleConfig = {
  // Reporting alone grants 0 immediate points; only a tiny bonus after cleanup verification/real report confirmation.
  verifiedReportPoints: 10,
  verifiedCleanupBasePoints: {
    low: 60,
    medium: 100,
    high: 160,
    critical: 240,
  },
  streakBonus7Days: 75,
  maxDailyReportsPerUser: 15,
  maxDailyCleanupsRewardedPerUser: 8,
  requireVerifiedCleanupForPrimaryRewards: true,
};

export const BADGE_DEFINITIONS = [
  { code: 'first_cleanup', name: 'First Cleanup', threshold: 1 },
  { code: 'plastic_warrior', name: 'Plastic Warrior', threshold: 5 },
  { code: 'community_champion', name: 'Community Champion', threshold: 10 },
  { code: 'streak_7', name: '7-Day Green Streak', threshold: 7 },
  { code: 'neighbourhood_guardian', name: 'Neighbourhood Guardian', threshold: 25 },
  { code: 'adopt_street_champion', name: 'Adopt-a-Street Champion', threshold: 5 },
] as const;
