export const REPORT_STATUSES = [
  'NEW',
  'AI_REVIEW',
  'VERIFIED',
  'OPEN_FOR_CLEANUP',
  'CLAIMED',
  'CLEANING',
  'CLEANUP_SUBMITTED',
  'VERIFICATION_PENDING',
  'COMPLETED',
  'REJECTED',
  'DUPLICATE',
  'DISPUTED',
  'CANCELLED',
  'REOPENED',
] as const;

export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const ROLE_KEYS = [
  'citizen',
  'volunteer',
  'ngo_coordinator',
  'authority_officer',
  'sponsor_manager',
  'moderator',
  'admin',
] as const;

export type RoleKey = (typeof ROLE_KEYS)[number];

export const ALLOWED_REPORT_TRANSITIONS: Record<ReportStatus, readonly ReportStatus[]> = {
  NEW: ['AI_REVIEW', 'CANCELLED', 'REJECTED'],
  AI_REVIEW: ['VERIFIED', 'DUPLICATE', 'REJECTED'],
  VERIFIED: ['OPEN_FOR_CLEANUP', 'REJECTED', 'DUPLICATE'],
  OPEN_FOR_CLEANUP: ['CLAIMED', 'CANCELLED', 'DISPUTED'],
  CLAIMED: ['CLEANING', 'OPEN_FOR_CLEANUP', 'CANCELLED'],
  CLEANING: ['CLEANUP_SUBMITTED', 'OPEN_FOR_CLEANUP', 'DISPUTED'],
  CLEANUP_SUBMITTED: ['VERIFICATION_PENDING', 'DISPUTED'],
  VERIFICATION_PENDING: ['COMPLETED', 'DISPUTED', 'REJECTED', 'CLEANING'],
  COMPLETED: ['REOPENED', 'DISPUTED'],
  REJECTED: [],
  DUPLICATE: [],
  DISPUTED: ['OPEN_FOR_CLEANUP', 'VERIFICATION_PENDING', 'COMPLETED', 'REJECTED'],
  CANCELLED: [],
  REOPENED: ['OPEN_FOR_CLEANUP', 'CLAIMED'],
};

const ELEVATED_REVIEW_ROLES: readonly RoleKey[] = ['admin', 'moderator', 'authority_officer'];
const CLEANER_ROLES: readonly RoleKey[] = ['volunteer', 'ngo_coordinator', 'authority_officer', 'admin'];

export function isValidTransition(from: ReportStatus, to: ReportStatus): boolean {
  return ALLOWED_REPORT_TRANSITIONS[from].includes(to);
}

export function canRoleTransitionReport(
  role: RoleKey,
  from: ReportStatus,
  to: ReportStatus,
  isReporter: boolean,
  isClaimant: boolean,
): boolean {
  if (!isValidTransition(from, to)) return false;

  if (role === 'admin') return true;
  if (role === 'sponsor_manager') return false; // Sponsors never alter report/cleanup verification states

  if (to === 'CANCELLED' && from === 'NEW' && isReporter) return true;
  if (to === 'REOPENED' && from === 'COMPLETED') {
    return role === 'citizen' || role === 'volunteer' || ELEVATED_REVIEW_ROLES.includes(role);
  }
  if (to === 'DISPUTED') {
    return isReporter || isClaimant || ELEVATED_REVIEW_ROLES.includes(role);
  }
  if (from === 'OPEN_FOR_CLEANUP' && to === 'CLAIMED') {
    return CLEANER_ROLES.includes(role);
  }
  if ((from === 'CLAIMED' && to === 'CLEANING') || (from === 'CLEANING' && to === 'CLEANUP_SUBMITTED')) {
    return isClaimant || ELEVATED_REVIEW_ROLES.includes(role);
  }
  if ((from === 'CLAIMED' || from === 'CLEANING') && to === 'OPEN_FOR_CLEANUP') {
    return isClaimant || ELEVATED_REVIEW_ROLES.includes(role);
  }

  return ELEVATED_REVIEW_ROLES.includes(role);
}
