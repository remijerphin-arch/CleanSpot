import test from 'node:test';
import assert from 'node:assert/strict';
import { InMemoryCleanSpotRepository } from '../../backend/database/in-memory-repository.ts';
import { NotificationService } from '../../backend/services/notification-service.ts';
import { RewardsService } from '../../backend/services/rewards-service.ts';
import { ReportService } from '../../backend/services/report-service.ts';
import { CleanupService } from '../../backend/services/cleanup-service.ts';
import { UnconfiguredVisionProvider } from '../../integrations/ai-providers/provider-interface.ts';
import { UnconfiguredSyntheticDetector } from '../../ai/ai-generated-image-detection/synthetic-detector.ts';
import { getServerSupabaseConfig } from '../../integrations/supabase/config.ts';
import type { Profile } from '../../shared/types/domain.ts';

function profile(id: string, role: Profile['primaryRole']): Profile {
  const now = new Date().toISOString();
  return {
    id,
    fullName: id,
    displayName: id,
    avatarUrl: null,
    phone: null,
    preferredLocale: 'en',
    homeLatitude: null,
    homeLongitude: null,
    primaryRole: role,
    roles: [role],
    isVerified: true,
    isSuspended: false,
    pointsBalance: 0,
    verifiedCleanupsCount: 0,
    createdAt: now,
    updatedAt: now,
  };
}

test('security: volunteers cannot claim hazardous medical waste tasks', async () => {
  const repo = new InMemoryCleanSpotRepository();
  await repo.saveProfile(profile('cit', 'citizen'));
  await repo.saveProfile(profile('vol', 'volunteer'));
  await repo.saveProfile(profile('auth', 'authority_officer'));

  const notif = new NotificationService(repo);
  const rewards = new RewardsService(repo, notif);
  const vision = new UnconfiguredVisionProvider();
  const reportSvc = new ReportService(repo, notif, vision, new UnconfiguredSyntheticDetector());
  const cleanupSvc = new CleanupService(repo, notif, rewards, vision);

  const created = await reportSvc.submitReport(
    { userId: 'cit', role: 'citizen', roles: ['citizen'], isSuspended: false },
    {
      latitude: 12.98,
      longitude: 77.6,
      address: 'Hospital Back Lane',
      wasteCategory: 'medical_waste',
      severity: 'critical',
      description: 'Discarded syringes and medical dressings near drain.',
      images: [
        {
          storagePath: 'report-images/med.jpg',
          mimeType: 'image/jpeg',
          fileSizeBytes: 150000,
          sha256Hash: '9'.repeat(64),
        },
      ],
    },
  );

  assert.equal(created.report.escalatedToAuthority, true);
  assert.equal(created.cleanupTask, null);

  await reportSvc.transitionReportStatus(
    { userId: 'auth', role: 'authority_officer', roles: ['authority_officer'], isSuspended: false },
    created.report.id,
    'VERIFIED',
    'Hazardous bio-waste confirmed',
  );

  // Even if manually forced open as a task, volunteer claim must be rejected
  const task = await repo.createCleanupTask({
    id: 'haz-task-1',
    reportId: created.report.id,
    title: 'Hazardous Cleanup',
    instructions: 'Authority hazmat only',
    safetyWarning: 'BIOHAZARD',
    isExclusive: true,
    maxVolunteers: 1,
    claimedByUserId: null,
    claimedByTeamId: null,
    claimedByNgoId: null,
    claimedAt: null,
    deadlineAt: null,
    status: 'open',
    pointsReward: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  await assert.rejects(
    () =>
      cleanupSvc.claimTask(
        { userId: 'vol', role: 'volunteer', roles: ['volunteer'], isSuspended: false },
        task.id,
      ),
    /FORBIDDEN: Hazardous waste/,
  );
});

test('security: idempotency blocks duplicate reward crediting', async () => {
  const repo = new InMemoryCleanSpotRepository();
  await repo.saveProfile(profile('vol', 'volunteer'));

  const e1 = await repo.creditPointsAtomic({
    userId: 'vol',
    txType: 'verified_cleanup_credit',
    pointsDelta: 100,
    referenceType: 'cleanup_task',
    referenceId: 'task-xyz',
    idempotencyKey: 'cleanup_verified:task-xyz:vol',
    reason: 'Verified cleanup',
    actorId: 'mod-1',
  });

  const e2 = await repo.creditPointsAtomic({
    userId: 'vol',
    txType: 'verified_cleanup_credit',
    pointsDelta: 100,
    referenceType: 'cleanup_task',
    referenceId: 'task-xyz',
    idempotencyKey: 'cleanup_verified:task-xyz:vol',
    reason: 'Duplicate credit attempt',
    actorId: 'mod-1',
  });

  assert.equal(e1.id, e2.id);
  const p = await repo.getProfileById('vol');
  assert.equal(p?.pointsBalance, 100);
});

test('security: server Supabase config refuses browser context', () => {
  (globalThis as Record<string, unknown>).window = {};
  try {
    assert.throws(() => getServerSupabaseConfig(), /SECURITY VIOLATION/);
  } finally {
    delete (globalThis as Record<string, unknown>).window;
  }
});
