import { BADGE_DEFINITIONS } from '../../../../shared/constants/reward-rules.ts';
import type { PointsLedgerEntry, Profile, RewardCatalogItem } from '../../../../shared/types/domain.ts';

export function buildEcoWalletScreenModel(params: {
  profile: Profile | null;
  ledger: PointsLedgerEntry[];
  catalog: RewardCatalogItem[];
}) {
  const balance = params.profile?.pointsBalance ?? 0;
  const cleanups = params.profile?.verifiedCleanupsCount ?? 0;

  return {
    pointsBalance: balance,
    verifiedCleanupsCount: cleanups,
    badges: BADGE_DEFINITIONS.map((b) => ({
      code: b.code,
      name: b.name,
      threshold: b.threshold,
      earned: cleanups >= b.threshold,
    })),
    affordableRewards: params.catalog.filter((r) => r.isActive && r.stockRemaining > 0 && balance >= r.pointsCost),
    recentLedger: params.ledger.slice(0, 10),
  };
}
