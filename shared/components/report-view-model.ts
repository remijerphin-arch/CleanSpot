import type { ReportStatus } from '../constants/report-lifecycle.ts';
import { WASTE_CATEGORY_METADATA, type WasteCategory } from '../constants/waste-categories.ts';
import { DESIGN_TOKENS } from '../constants/design-tokens.ts';
import type { Report } from '../types/domain.ts';

export interface StatusPresentation {
  label: string;
  tone: 'verified' | 'pending' | 'disputed' | 'neutral';
  colorHex: string;
}

const STATUS_LABELS: Record<ReportStatus, StatusPresentation> = {
  NEW: { label: 'Submitted', tone: 'neutral', colorHex: DESIGN_TOKENS.colors.status.neutral },
  AI_REVIEW: { label: 'Under Review', tone: 'pending', colorHex: DESIGN_TOKENS.colors.status.pending },
  VERIFIED: { label: 'Verified Hotspot', tone: 'verified', colorHex: DESIGN_TOKENS.colors.status.verified },
  OPEN_FOR_CLEANUP: { label: 'Open for Cleanup', tone: 'verified', colorHex: DESIGN_TOKENS.colors.brand.emerald500 },
  CLAIMED: { label: 'Volunteer Claimed', tone: 'pending', colorHex: DESIGN_TOKENS.colors.status.pending },
  CLEANING: { label: 'Cleanup In Progress', tone: 'pending', colorHex: DESIGN_TOKENS.colors.status.pending },
  CLEANUP_SUBMITTED: { label: 'Evidence Submitted', tone: 'pending', colorHex: DESIGN_TOKENS.colors.status.pending },
  VERIFICATION_PENDING: { label: 'Awaiting Verification', tone: 'pending', colorHex: DESIGN_TOKENS.colors.status.pending },
  COMPLETED: { label: 'Verified Clean', tone: 'verified', colorHex: DESIGN_TOKENS.colors.status.verified },
  REJECTED: { label: 'Rejected', tone: 'disputed', colorHex: DESIGN_TOKENS.colors.status.disputed },
  DUPLICATE: { label: 'Duplicate Report', tone: 'neutral', colorHex: DESIGN_TOKENS.colors.status.neutral },
  DISPUTED: { label: 'Disputed', tone: 'disputed', colorHex: DESIGN_TOKENS.colors.status.disputed },
  CANCELLED: { label: 'Cancelled', tone: 'neutral', colorHex: DESIGN_TOKENS.colors.status.neutral },
  REOPENED: { label: 'Reopened Hotspot', tone: 'disputed', colorHex: DESIGN_TOKENS.colors.severity.high },
};

export function getStatusPresentation(status: ReportStatus): StatusPresentation {
  return STATUS_LABELS[status];
}

export function getCategorySafetyBanner(category: WasteCategory): {
  showHazardAlert: boolean;
  message: string;
} {
  const meta = WASTE_CATEGORY_METADATA[category];
  return {
    showHazardAlert: meta.hazardLevel === 'hazardous_authority_only',
    message: meta.safetyWarning,
  };
}

export function buildHotspotMarkerViewModel(report: Report) {
  const statusInfo = getStatusPresentation(report.status);
  return {
    id: report.id,
    coordinate: { latitude: report.latitude, longitude: report.longitude },
    title: WASTE_CATEGORY_METADATA[report.wasteCategory].label,
    subtitle: `${statusInfo.label} · ${report.severity.toUpperCase()}`,
    pinColor: DESIGN_TOKENS.colors.severity[report.severity],
    hazardous: report.hazardLevel === 'hazardous_authority_only',
  };
}
