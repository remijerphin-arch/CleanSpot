import type { CleanlinessScore, CleanlinessScoreBreakdown, Report } from '../types/domain.ts';

const ACTIVE_STATUSES = new Set([
  'VERIFIED',
  'OPEN_FOR_CLEANUP',
  'CLAIMED',
  'CLEANING',
  'CLEANUP_SUBMITTED',
  'VERIFICATION_PENDING',
  'REOPENED',
]);

const SEVERITY_WEIGHT: Record<Report['severity'], number> = {
  low: 2,
  medium: 4.5,
  high: 8,
  critical: 13,
};

/**
 * Computes an explainable 0..100 Cleanliness Score from verified reports and verified cleanups.
 * Does not reward unverified complaints and penalizes unresolved, recurring, or reopened hotspots.
 */
export function calculateCleanlinessScore(params: {
  scopeType: CleanlinessScore['scopeType'];
  scopeId: string | null;
  scopeLabel: string;
  reports: Report[];
  recurringHotspotCount: number;
  activeVolunteerCount: number;
}): CleanlinessScore {
  const { scopeType, scopeId, scopeLabel, reports, recurringHotspotCount, activeVolunteerCount } = params;

  const validReports = reports.filter(
    (r) => r.status !== 'REJECTED' && r.status !== 'DUPLICATE' && r.status !== 'CANCELLED',
  );
  const unresolvedReports = validReports.filter((r) => ACTIVE_STATUSES.has(r.status));
  const completedReports = validReports.filter((r) => r.status === 'COMPLETED');
  const reopenedReports = validReports.filter((r) => r.status === 'REOPENED');

  const resolutionHoursList = completedReports
    .filter((r) => r.verifiedAt && r.completedAt)
    .map((r) => Math.max(0.5, (Date.parse(r.completedAt!) - Date.parse(r.verifiedAt!)) / 3_600_000));

  const avgResolutionHours =
    resolutionHoursList.length > 0
      ? Number((resolutionHoursList.reduce((a, b) => a + b, 0) / resolutionHoursList.length).toFixed(2))
      : null;

  const baseScore = 88;
  const unresolvedPenalty = Math.min(40, unresolvedReports.length * 4.5);
  const severityPenalty = Math.min(
    28,
    unresolvedReports.reduce((acc, r) => acc + SEVERITY_WEIGHT[r.severity], 0) * 0.65,
  );
  const reopenedPenalty = Math.min(18, reopenedReports.length * 6);
  const recurrencePenalty = Math.min(20, recurringHotspotCount * 5);

  const resolutionSpeedBonus =
    avgResolutionHours === null
      ? 0
      : avgResolutionHours <= 24
        ? 8
        : avgResolutionHours <= 72
          ? 4
          : 1;

  const participationBonus = Math.min(8, completedReports.length * 1.2 + activeVolunteerCount * 0.4);

  const rawScore =
    baseScore -
    unresolvedPenalty -
    severityPenalty -
    reopenedPenalty -
    recurrencePenalty +
    resolutionSpeedBonus +
    participationBonus;

  const clamped = Number(Math.max(0, Math.min(100, rawScore)).toFixed(2));

  const breakdown: CleanlinessScoreBreakdown = {
    baseScore,
    unresolvedPenalty: Number(unresolvedPenalty.toFixed(2)),
    severityPenalty: Number(severityPenalty.toFixed(2)),
    reopenedPenalty: Number(reopenedPenalty.toFixed(2)),
    recurrencePenalty: Number(recurrencePenalty.toFixed(2)),
    resolutionSpeedBonus: Number(resolutionSpeedBonus.toFixed(2)),
    participationBonus: Number(participationBonus.toFixed(2)),
    explanation:
      'Starts at baseline 88; deducts points for unresolved verified reports, weighted severity, reopened sites, and recurring hotspots; adds bounded credit for fast verified turnaround and active cleanup participation.',
  };

  return {
    scopeType,
    scopeId,
    scopeLabel,
    score: clamped,
    totalReports: validReports.length,
    verifiedCleanups: completedReports.length,
    unresolvedHotspots: unresolvedReports.length,
    reopenedReports: reopenedReports.length,
    avgResolutionHours,
    formulaBreakdown: breakdown,
    computedAt: new Date().toISOString(),
  };
}
