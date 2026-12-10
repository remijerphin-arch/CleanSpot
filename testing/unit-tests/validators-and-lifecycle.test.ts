import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canRoleTransitionReport,
  isValidTransition,
} from '../../shared/constants/report-lifecycle.ts';
import { isHazardousCategory, WASTE_CATEGORY_METADATA } from '../../shared/constants/waste-categories.ts';
import { validateCreateReportInput } from '../../shared/validators/schemas.ts';
import { calculateCleanlinessScore } from '../../shared/utilities/cleanliness-score.ts';
import { t } from '../../modules/multilingual-support/translator.ts';

test('report lifecycle blocks arbitrary jumps and sponsor overrides', () => {
  assert.equal(isValidTransition('NEW', 'COMPLETED'), false);
  assert.equal(isValidTransition('NEW', 'AI_REVIEW'), true);
  assert.equal(isValidTransition('VERIFICATION_PENDING', 'COMPLETED'), true);

  assert.equal(
    canRoleTransitionReport('sponsor_manager', 'AI_REVIEW', 'VERIFIED', false, false),
    false,
  );
  assert.equal(
    canRoleTransitionReport('citizen', 'OPEN_FOR_CLEANUP', 'COMPLETED', true, false),
    false,
  );
  assert.equal(
    canRoleTransitionReport('moderator', 'AI_REVIEW', 'VERIFIED', false, false),
    true,
  );
});

test('hazardous waste categories escalate to authorities and disallow volunteer handling', () => {
  assert.equal(isHazardousCategory('medical_waste'), true);
  assert.equal(isHazardousCategory('industrial_waste'), true);
  assert.equal(isHazardousCategory('plastic_waste'), false);

  assert.equal(WASTE_CATEGORY_METADATA.medical_waste.volunteerEligible, false);
  assert.equal(WASTE_CATEGORY_METADATA.plastic_waste.volunteerEligible, true);
});

test('report input validator rejects invalid GPS and missing SHA-256 hash', () => {
  const bad = validateCreateReportInput({
    latitude: 0,
    longitude: 0,
    wasteCategory: 'plastic_waste',
    severity: 'medium',
    description: 'Plastic bottles dumped near park gate',
    images: [],
  });
  assert.equal(bad.success, false);

  const ok = validateCreateReportInput({
    latitude: 12.9716,
    longitude: 77.5946,
    address: 'MG Road, Bengaluru',
    wasteCategory: 'plastic_waste',
    severity: 'medium',
    description: 'Plastic bottles and wrappers piled beside bus shelter.',
    images: [
      {
        storagePath: 'report-images/sample.jpg',
        mimeType: 'image/jpeg',
        fileSizeBytes: 245000,
        sha256Hash: 'a'.repeat(64),
      },
    ],
  });
  assert.equal(ok.success, true);
});

test('cleanliness score explains deductions and reflects verified cleanups', () => {
  const score = calculateCleanlinessScore({
    scopeType: 'neighbourhood',
    scopeId: 'nb-1',
    scopeLabel: 'Indiranagar',
    recurringHotspotCount: 1,
    activeVolunteerCount: 4,
    reports: [
      {
        id: 'r1',
        reporterId: 'u1',
        neighbourhoodId: 'nb-1',
        hotspotId: 'h1',
        assignedAuthorityId: null,
        assignedNgoId: null,
        assignedTeamId: null,
        latitude: 12.97,
        longitude: 77.64,
        address: '100ft Road',
        wasteCategory: 'plastic_waste',
        hazardLevel: 'standard',
        severity: 'medium',
        description: 'Cleaned pile',
        status: 'COMPLETED',
        duplicateOfReportId: null,
        requiresHumanReview: false,
        escalatedToAuthority: false,
        verifiedAt: '2026-12-01T10:00:00.000Z',
        completedAt: '2026-12-01T18:00:00.000Z',
        createdAt: '2026-12-01T09:00:00.000Z',
        updatedAt: '2026-12-01T18:00:00.000Z',
      },
    ],
  });

  assert.ok(score.score > 80 && score.score <= 100);
  assert.equal(score.verifiedCleanups, 1);
  assert.equal(score.avgResolutionHours, 8);
  assert.ok(score.formulaBreakdown.explanation.length > 20);
});

test('multilingual translator resolves all 6 configured languages', () => {
  assert.equal(t('en', 'nav.report'), 'Report Waste');
  assert.ok(t('kn', 'nav.report').length > 0);
  assert.ok(t('hi', 'nav.report').length > 0);
  assert.ok(t('ta', 'nav.report').length > 0);
  assert.ok(t('te', 'nav.report').length > 0);
  assert.ok(t('ml', 'nav.report').length > 0);
});
