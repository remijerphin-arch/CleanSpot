import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyUploadedImageMetadata } from '../../ai/image-verification/image-verifier.ts';
import { detectDuplicateReport } from '../../ai/duplicate-detection/duplicate-detector.ts';
import { CleanupVerificationService } from '../../ai/cleanup-verification/cleanup-verifier.ts';
import { UnconfiguredVisionProvider } from '../../integrations/ai-providers/provider-interface.ts';
import { UnconfiguredSyntheticDetector } from '../../ai/ai-generated-image-detection/synthetic-detector.ts';
import { inspectLiveCameraFrame } from '../../ai/ai-camera/camera-architecture.ts';
import type { CleanupEvidence, Report } from '../../shared/types/domain.ts';

test('image verification flags reused SHA-256 hashes and provides reliability disclaimer', () => {
  const hash = 'b'.repeat(64);
  const res = verifyUploadedImageMetadata({
    mimeType: 'image/jpeg',
    fileSizeBytes: 120_000,
    widthPx: 1280,
    heightPx: 720,
    sha256Hash: hash,
    reportLatitude: 12.97,
    reportLongitude: 77.59,
    knownHashes: new Set([hash]),
  });
  assert.equal(res.reusedImageDetected, true);
  assert.equal(res.reviewRecommendation, 'reject_candidate');
  assert.ok(res.reliabilityDisclaimer.includes('cannot guarantee'));
});

test('duplicate detector catches nearby active hotspot within 50m and 72h', () => {
  const existing: Array<Report & { imageHashes?: string[] }> = [
    {
      id: 'rep-1',
      reporterId: 'u1',
      neighbourhoodId: null,
      hotspotId: 'h1',
      assignedAuthorityId: null,
      assignedNgoId: null,
      assignedTeamId: null,
      latitude: 12.9716,
      longitude: 77.5946,
      address: 'Park corner',
      wasteCategory: 'plastic_waste',
      hazardLevel: 'standard',
      severity: 'medium',
      description: 'Dump near park bench',
      status: 'OPEN_FOR_CLEANUP',
      duplicateOfReportId: null,
      requiresHumanReview: false,
      escalatedToAuthority: false,
      verifiedAt: '2026-12-10T10:00:00.000Z',
      completedAt: null,
      createdAt: '2026-12-10T09:00:00.000Z',
      updatedAt: '2026-12-10T10:00:00.000Z',
      imageHashes: ['c'.repeat(64)],
    },
  ];

  const dup = detectDuplicateReport(
    {
      latitude: 12.97165,
      longitude: 77.59465,
      sha256Hashes: ['d'.repeat(64)],
      createdAtIso: '2026-12-10T11:00:00.000Z',
    },
    existing,
  );
  assert.equal(dup.isDuplicate, true);
  assert.equal(dup.matchedReportId, 'rep-1');
});

test('cleanup verification rejects reused before/after hashes and routes unconfigured AI to human review', async () => {
  const verifier = new CleanupVerificationService(new UnconfiguredVisionProvider());
  const report: Report = {
    id: 'r1',
    reporterId: 'u1',
    neighbourhoodId: null,
    hotspotId: null,
    assignedAuthorityId: null,
    assignedNgoId: null,
    assignedTeamId: null,
    latitude: 12.9716,
    longitude: 77.5946,
    address: 'Street 1',
    wasteCategory: 'mixed_waste',
    hazardLevel: 'standard',
    severity: 'medium',
    description: 'Mixed litter',
    status: 'VERIFICATION_PENDING',
    duplicateOfReportId: null,
    requiresHumanReview: false,
    escalatedToAuthority: false,
    verifiedAt: null,
    completedAt: null,
    createdAt: '2026-12-10T09:00:00.000Z',
    updatedAt: '2026-12-10T09:00:00.000Z',
  };

  const reusedEvidence: CleanupEvidence[] = [
    {
      id: 'e1',
      taskId: 't1',
      submittedBy: 'v1',
      phase: 'before',
      mediaType: 'image',
      storagePath: 'cleanup-evidence/before.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 10000,
      sha256Hash: 'e'.repeat(64),
      latitude: 12.9716,
      longitude: 77.5946,
      capturedAt: null,
      notes: '',
      createdAt: '2026-12-10T10:00:00.000Z',
    },
    {
      id: 'e2',
      taskId: 't1',
      submittedBy: 'v1',
      phase: 'after',
      mediaType: 'image',
      storagePath: 'cleanup-evidence/after.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 10000,
      sha256Hash: 'e'.repeat(64), // identical hash fraud attempt
      latitude: 12.9716,
      longitude: 77.5946,
      capturedAt: null,
      notes: '',
      createdAt: '2026-12-10T10:30:00.000Z',
    },
  ];

  const rejected = await verifier.verifyEvidence({
    report,
    evidence: reusedEvidence,
    knownEvidenceHashes: new Set(),
  });
  assert.equal(rejected.decision, 'rejected');
  assert.equal(rejected.evidenceReusedFlag, true);

  const distinctEvidence = [
    reusedEvidence[0]!,
    { ...reusedEvidence[1]!, sha256Hash: 'f'.repeat(64) },
  ];
  const unconfigured = await verifier.verifyEvidence({
    report,
    evidence: distinctEvidence,
    knownEvidenceHashes: new Set(),
  });
  assert.equal(unconfigured.decision, 'human_review_required');
});

test('synthetic detector and AI camera honestly report unconfigured/coming-soon status', async () => {
  const synth = await new UnconfiguredSyntheticDetector().detect();
  assert.equal(synth.isConfigured, false);
  assert.equal(synth.reviewStatus, 'human_review_required');

  const cam = inspectLiveCameraFrame();
  assert.equal(cam.status, 'COMING_SOON');
  assert.equal(cam.operational, false);
});
