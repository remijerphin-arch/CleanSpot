import type { Hotspot } from '../../shared/types/domain.ts';

export interface HotspotRiskPrediction {
  hotspotId: string;
  recurrenceRiskScore: number; // 0..1
  riskBand: 'low' | 'moderate' | 'high';
  recommendedInspectionDays: number;
  rationale: string;
}

export function predictHotspotRecurrence(hotspot: Hotspot): HotspotRiskPrediction {
  const reportFactor = Math.min(0.45, hotspot.reportCount * 0.06);
  const reopenFactor = Math.min(0.35, hotspot.reopenedCount * 0.14);
  const severityFactor =
    hotspot.currentSeverity === 'critical'
      ? 0.2
      : hotspot.currentSeverity === 'high'
        ? 0.14
        : hotspot.currentSeverity === 'medium'
          ? 0.08
          : 0.03;

  const score = Number(Math.min(1, reportFactor + reopenFactor + severityFactor).toFixed(3));
  const riskBand: HotspotRiskPrediction['riskBand'] =
    score >= 0.65 ? 'high' : score >= 0.35 ? 'moderate' : 'low';
  const recommendedInspectionDays = riskBand === 'high' ? 3 : riskBand === 'moderate' ? 7 : 14;

  return {
    hotspotId: hotspot.id,
    recurrenceRiskScore: score,
    riskBand,
    recommendedInspectionDays,
    rationale: `Based on ${hotspot.reportCount} historical reports, ${hotspot.reopenedCount} reopened cleanups, and ${hotspot.currentSeverity} severity.`,
  };
}
