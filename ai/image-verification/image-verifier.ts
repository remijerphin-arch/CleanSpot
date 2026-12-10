export interface ImageInspectionInput {
  mimeType: string;
  fileSizeBytes: number;
  widthPx: number | null;
  heightPx: number | null;
  sha256Hash: string;
  exifLatitude?: number | null;
  exifLongitude?: number | null;
  reportLatitude: number;
  reportLongitude: number;
  knownHashes: Set<string>;
}

export interface ImageVerificationOutcome {
  imageValidityPassed: boolean;
  reusedImageDetected: boolean;
  manipulationRisk: 'low' | 'medium' | 'high' | 'unknown';
  suspiciousSignals: string[];
  confidence: number;
  reviewRecommendation: 'auto_pass' | 'human_review_required' | 'reject_candidate';
  reliabilityDisclaimer: string;
}

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function verifyUploadedImageMetadata(input: ImageInspectionInput): ImageVerificationOutcome {
  const signals: string[] = [];
  let valid = true;

  if (!ALLOWED_MIMES.has(input.mimeType)) {
    valid = false;
    signals.push(`Unsupported MIME type: ${input.mimeType}`);
  }
  if (input.fileSizeBytes < 1024 || input.fileSizeBytes > 10 * 1024 * 1024) {
    valid = false;
    signals.push('File size outside safe inspection bounds (1KB - 10MB).');
  }
  if (input.widthPx !== null && input.heightPx !== null) {
    if (input.widthPx < 320 || input.heightPx < 240) {
      valid = false;
      signals.push('Image dimensions too small for reliable waste verification (<320x240).');
    }
  } else {
    signals.push('Image dimensions missing from upload metadata.');
  }

  const reused = input.knownHashes.has(input.sha256Hash.toLowerCase());
  if (reused) {
    signals.push('Exact SHA-256 image hash already exists in CleanSpot records.');
  }

  if (input.exifLatitude === null || input.exifLatitude === undefined || input.exifLongitude === null || input.exifLongitude === undefined) {
    signals.push('EXIF GPS metadata absent (common in stripped uploads; verify location context).');
  }

  let manipulationRisk: ImageVerificationOutcome['manipulationRisk'] = 'unknown';
  let reviewRecommendation: ImageVerificationOutcome['reviewRecommendation'] = 'human_review_required';

  if (!valid || reused) {
    manipulationRisk = 'high';
    reviewRecommendation = 'reject_candidate';
  } else if (signals.length === 0) {
    manipulationRisk = 'low';
    reviewRecommendation = 'human_review_required'; // Pixel forensic model not yet attached
  } else {
    manipulationRisk = 'medium';
    reviewRecommendation = 'human_review_required';
  }

  return {
    imageValidityPassed: valid,
    reusedImageDetected: reused,
    manipulationRisk,
    suspiciousSignals: signals,
    confidence: valid && !reused ? 0.55 : 0.9,
    reviewRecommendation,
    reliabilityDisclaimer:
      'Automated metadata and hash checks cannot guarantee absence of pixel manipulation; uncertain or unverified media requires human review.',
  };
}
