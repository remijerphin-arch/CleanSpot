import { REPORT_STATUSES, type ReportStatus } from '../constants/report-lifecycle.ts';
import { WASTE_CATEGORIES, type WasteCategory } from '../constants/waste-categories.ts';
import type { ReportSeverity } from '../types/domain.ts';

export interface ValidationIssue {
  field: string;
  message: string;
}

export type ValidationResult<T> =
  | { success: true; data: T }
  | { success: false; issues: ValidationIssue[] };

const SEVERITIES: readonly ReportSeverity[] = ['low', 'medium', 'high', 'critical'];
const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_EVIDENCE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'video/quicktime',
]);

export function isValidCoordinate(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

export interface CreateReportInput {
  latitude: number;
  longitude: number;
  address: string;
  wasteCategory: WasteCategory;
  severity: ReportSeverity;
  description: string;
  neighbourhoodId?: string | null;
  images: Array<{
    storagePath: string;
    mimeType: string;
    fileSizeBytes: number;
    widthPx?: number | null;
    heightPx?: number | null;
    sha256Hash: string;
    perceptualHash?: string | null;
    exifLatitude?: number | null;
    exifLongitude?: number | null;
    capturedAt?: string | null;
  }>;
}

export function validateCreateReportInput(raw: unknown): ValidationResult<CreateReportInput> {
  const issues: ValidationIssue[] = [];
  if (!raw || typeof raw !== 'object') {
    return { success: false, issues: [{ field: 'body', message: 'Request body must be an object.' }] };
  }
  const input = raw as Record<string, unknown>;

  if (!isValidCoordinate(input.latitude, input.longitude)) {
    issues.push({ field: 'coordinates', message: 'Valid non-zero GPS latitude (-90..90) and longitude (-180..180) are required.' });
  }

  if (typeof input.wasteCategory !== 'string' || !WASTE_CATEGORIES.includes(input.wasteCategory as WasteCategory)) {
    issues.push({ field: 'wasteCategory', message: 'Invalid waste category.' });
  }

  if (typeof input.severity !== 'string' || !SEVERITIES.includes(input.severity as ReportSeverity)) {
    issues.push({ field: 'severity', message: 'Severity must be low, medium, high, or critical.' });
  }

  if (typeof input.description !== 'string' || input.description.trim().length < 10 || input.description.trim().length > 2000) {
    issues.push({ field: 'description', message: 'Description must be between 10 and 2000 characters.' });
  }

  if (!Array.isArray(input.images) || input.images.length === 0 || input.images.length > 6) {
    issues.push({ field: 'images', message: 'At least 1 and at most 6 report images are required.' });
  } else {
    input.images.forEach((img, idx) => {
      if (!img || typeof img !== 'object') {
        issues.push({ field: `images[${idx}]`, message: 'Image metadata object is required.' });
        return;
      }
      const im = img as Record<string, unknown>;
      if (typeof im.storagePath !== 'string' || im.storagePath.trim().length < 3 || im.storagePath.includes('..')) {
        issues.push({ field: `images[${idx}].storagePath`, message: 'Invalid storage path.' });
      }
      if (typeof im.mimeType !== 'string' || !ALLOWED_IMAGE_MIME_TYPES.has(im.mimeType)) {
        issues.push({ field: `images[${idx}].mimeType`, message: 'Only JPEG, PNG, and WebP images are permitted.' });
      }
      if (typeof im.fileSizeBytes !== 'number' || im.fileSizeBytes <= 0 || im.fileSizeBytes > 10 * 1024 * 1024) {
        issues.push({ field: `images[${idx}].fileSizeBytes`, message: 'Image size must be between 1 byte and 10 MB.' });
      }
      if (typeof im.sha256Hash !== 'string' || !/^[a-f0-9]{64}$/i.test(im.sha256Hash)) {
        issues.push({ field: `images[${idx}].sha256Hash`, message: 'Valid 64-char hex SHA-256 hash is required.' });
      }
    });
  }

  if (issues.length > 0) return { success: false, issues };

  return {
    success: true,
    data: {
      latitude: input.latitude as number,
      longitude: input.longitude as number,
      address: typeof input.address === 'string' ? input.address.trim() : '',
      wasteCategory: input.wasteCategory as WasteCategory,
      severity: input.severity as ReportSeverity,
      description: (input.description as string).trim(),
      neighbourhoodId: typeof input.neighbourhoodId === 'string' ? input.neighbourhoodId : null,
      images: input.images as CreateReportInput['images'],
    },
  };
}

export interface TransitionReportInput {
  toStatus: ReportStatus;
  reason: string;
}

export function validateTransitionReportInput(raw: unknown): ValidationResult<TransitionReportInput> {
  const issues: ValidationIssue[] = [];
  if (!raw || typeof raw !== 'object') {
    return { success: false, issues: [{ field: 'body', message: 'Request body must be an object.' }] };
  }
  const input = raw as Record<string, unknown>;

  if (typeof input.toStatus !== 'string' || !REPORT_STATUSES.includes(input.toStatus as ReportStatus)) {
    issues.push({ field: 'toStatus', message: 'Invalid target report status.' });
  }
  if (typeof input.reason !== 'string' || input.reason.trim().length < 3 || input.reason.trim().length > 500) {
    issues.push({ field: 'reason', message: 'Transition reason (3-500 chars) is required for audit logging.' });
  }

  if (issues.length > 0) return { success: false, issues };
  return {
    success: true,
    data: {
      toStatus: input.toStatus as ReportStatus,
      reason: (input.reason as string).trim(),
    },
  };
}

export interface SubmitCleanupEvidenceInput {
  evidence: Array<{
    phase: 'before' | 'during' | 'after';
    mediaType: 'image' | 'video';
    storagePath: string;
    mimeType: string;
    fileSizeBytes: number;
    sha256Hash: string;
    latitude?: number | null;
    longitude?: number | null;
    capturedAt?: string | null;
    notes?: string;
  }>;
}

export function validateCleanupEvidenceInput(raw: unknown): ValidationResult<SubmitCleanupEvidenceInput> {
  const issues: ValidationIssue[] = [];
  if (!raw || typeof raw !== 'object') {
    return { success: false, issues: [{ field: 'body', message: 'Request body must be an object.' }] };
  }
  const input = raw as Record<string, unknown>;
  if (!Array.isArray(input.evidence) || input.evidence.length === 0 || input.evidence.length > 12) {
    return { success: false, issues: [{ field: 'evidence', message: 'Provide 1 to 12 evidence items.' }] };
  }

  let hasBefore = false;
  let hasAfter = false;

  input.evidence.forEach((item, idx) => {
    if (!item || typeof item !== 'object') {
      issues.push({ field: `evidence[${idx}]`, message: 'Invalid evidence entry.' });
      return;
    }
    const ev = item as Record<string, unknown>;
    if (ev.phase === 'before') hasBefore = true;
    if (ev.phase === 'after') hasAfter = true;
    if (ev.phase !== 'before' && ev.phase !== 'during' && ev.phase !== 'after') {
      issues.push({ field: `evidence[${idx}].phase`, message: 'Phase must be before, during, or after.' });
    }
    if (ev.mediaType !== 'image' && ev.mediaType !== 'video') {
      issues.push({ field: `evidence[${idx}].mediaType`, message: 'mediaType must be image or video.' });
    }
    if (typeof ev.mimeType !== 'string' || !ALLOWED_EVIDENCE_MIME_TYPES.has(ev.mimeType)) {
      issues.push({ field: `evidence[${idx}].mimeType`, message: 'Unsupported evidence MIME type.' });
    }
    if (typeof ev.storagePath !== 'string' || ev.storagePath.trim().length < 3 || ev.storagePath.includes('..')) {
      issues.push({ field: `evidence[${idx}].storagePath`, message: 'Invalid evidence storage path.' });
    }
    if (typeof ev.fileSizeBytes !== 'number' || ev.fileSizeBytes <= 0 || ev.fileSizeBytes > 50 * 1024 * 1024) {
      issues.push({ field: `evidence[${idx}].fileSizeBytes`, message: 'File size must be <= 50 MB.' });
    }
    if (typeof ev.sha256Hash !== 'string' || !/^[a-f0-9]{64}$/i.test(ev.sha256Hash)) {
      issues.push({ field: `evidence[${idx}].sha256Hash`, message: 'Valid SHA-256 hash is required.' });
    }
  });

  if (!hasBefore || !hasAfter) {
    issues.push({ field: 'evidence', message: 'Both before-cleanup and after-cleanup evidence are required.' });
  }

  if (issues.length > 0) return { success: false, issues };
  return { success: true, data: { evidence: input.evidence as SubmitCleanupEvidenceInput['evidence'] } };
}
