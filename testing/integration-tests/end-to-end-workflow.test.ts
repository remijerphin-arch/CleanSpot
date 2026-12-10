import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { InMemoryCleanSpotRepository } from '../../backend/database/in-memory-repository.ts';
import { createCleanSpotHandler } from '../../backend/api/router.ts';
import type { Profile } from '../../shared/types/domain.ts';

function makeProfile(id: string, primaryRole: Profile['primaryRole']): Profile {
  const now = new Date().toISOString();
  return {
    id,
    fullName: `${primaryRole} User`,
    displayName: primaryRole,
    avatarUrl: null,
    phone: null,
    preferredLocale: 'en',
    homeLatitude: 12.9716,
    homeLongitude: 77.5946,
    primaryRole,
    roles: [primaryRole],
    isVerified: true,
    isSuspended: false,
    pointsBalance: 0,
    verifiedCleanupsCount: 0,
    createdAt: now,
    updatedAt: now,
  };
}

test('full connected workflow: report -> verify -> exclusive claim -> evidence -> approve -> points credited', async () => {
  const repo = new InMemoryCleanSpotRepository();
  await repo.saveProfile(makeProfile('citizen-1', 'citizen'));
  await repo.saveProfile(makeProfile('vol-1', 'volunteer'));
  await repo.saveProfile(makeProfile('vol-2', 'volunteer'));
  await repo.saveProfile(makeProfile('mod-1', 'moderator'));

  const handler = createCleanSpotHandler({
    repo,
    tokenVerifier: {
      async verify(token: string) {
        return token; // test token equals userId
      },
    },
  });

  const server = createServer((req, res) => void handler(req, res));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Citizen submits report
    const createRes = await fetch(`${baseUrl}/api/v1/reports`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer citizen-1',
      },
      body: JSON.stringify({
        latitude: 12.972,
        longitude: 77.595,
        address: 'Cubbon Park East Gate',
        wasteCategory: 'plastic_waste',
        severity: 'high',
        description: 'Large accumulation of plastic bottles and wrappers along footpath.',
        images: [
          {
            storagePath: 'report-images/park1.jpg',
            mimeType: 'image/jpeg',
            fileSizeBytes: 340000,
            widthPx: 1280,
            heightPx: 960,
            sha256Hash: '1'.repeat(64),
          },
        ],
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as { ok: boolean; data: { report: { id: string; status: string } } };
    assert.equal(created.ok, true);
    assert.equal(created.data.report.status, 'AI_REVIEW');
    const reportId = created.data.report.id;

    // 2. Citizen wallet still 0 points before cleanup verification
    const walletBefore = await fetch(`${baseUrl}/api/v1/rewards/wallet`, {
      headers: { Authorization: 'Bearer citizen-1' },
    }).then((r) => r.json() as Promise<{ data: { balance: number } }>);
    assert.equal(walletBefore.data.balance, 0);

    // 3. Moderator verifies and opens report for cleanup
    const verifyRes = await fetch(`${baseUrl}/api/v1/reports/${reportId}/transition`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer mod-1' },
      body: JSON.stringify({ toStatus: 'VERIFIED', reason: 'Confirmed waste photo' }),
    });
    assert.equal(verifyRes.status, 200);

    const openRes = await fetch(`${baseUrl}/api/v1/reports/${reportId}/transition`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer mod-1' },
      body: JSON.stringify({ toStatus: 'OPEN_FOR_CLEANUP', reason: 'Safe for community cleanup' }),
    });
    assert.equal(openRes.status, 200);
    const opened = (await openRes.json()) as { data: { cleanupTask: { id: string } } };
    const taskId = opened.data.cleanupTask.id;

    // 4. Volunteer 1 claims task; Volunteer 2 gets 409 CONFLICT
    const claim1 = await fetch(`${baseUrl}/api/v1/cleanups/${taskId}/claim`, {
      method: 'POST',
      headers: { Authorization: 'Bearer vol-1' },
    });
    assert.equal(claim1.status, 200);

    const claim2 = await fetch(`${baseUrl}/api/v1/cleanups/${taskId}/claim`, {
      method: 'POST',
      headers: { Authorization: 'Bearer vol-2' },
    });
    assert.equal(claim2.status, 409);

    // 5. Volunteer 1 starts and submits before/after evidence
    const startRes = await fetch(`${baseUrl}/api/v1/cleanups/${taskId}/start`, {
      method: 'POST',
      headers: { Authorization: 'Bearer vol-1' },
    });
    assert.equal(startRes.status, 200);

    const evRes = await fetch(`${baseUrl}/api/v1/cleanups/${taskId}/evidence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer vol-1' },
      body: JSON.stringify({
        evidence: [
          {
            phase: 'before',
            mediaType: 'image',
            storagePath: 'cleanup-evidence/before.jpg',
            mimeType: 'image/jpeg',
            fileSizeBytes: 250000,
            sha256Hash: '2'.repeat(64),
            latitude: 12.972,
            longitude: 77.595,
          },
          {
            phase: 'after',
            mediaType: 'image',
            storagePath: 'cleanup-evidence/after.jpg',
            mimeType: 'image/jpeg',
            fileSizeBytes: 260000,
            sha256Hash: '3'.repeat(64),
            latitude: 12.972,
            longitude: 77.595,
          },
        ],
      }),
    });
    assert.equal(evRes.status, 200);

    // 6. Moderator approves cleanup -> points credited to Volunteer (160) & Citizen (10)
    const approveRes = await fetch(`${baseUrl}/api/v1/cleanups/${taskId}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer mod-1' },
      body: JSON.stringify({ decision: 'approved', notes: 'Before/after clearly shows area cleared.' }),
    });
    assert.equal(approveRes.status, 200);

    const volWallet = await fetch(`${baseUrl}/api/v1/rewards/wallet`, {
      headers: { Authorization: 'Bearer vol-1' },
    }).then((r) => r.json() as Promise<{ data: { balance: number; verifiedCleanupsCount: number } }>);
    assert.equal(volWallet.data.balance, 160);
    assert.equal(volWallet.data.verifiedCleanupsCount, 1);

    const citizenWallet = await fetch(`${baseUrl}/api/v1/rewards/wallet`, {
      headers: { Authorization: 'Bearer citizen-1' },
    }).then((r) => r.json() as Promise<{ data: { balance: number } }>);
    assert.equal(citizenWallet.data.balance, 10);

    // 7. Cleanliness score reflects completed cleanup
    const scoreRes = await fetch(`${baseUrl}/api/v1/analytics/cleanliness`).then(
      (r) => r.json() as Promise<{ data: { verifiedCleanups: number } }>,
    );
    assert.equal(scoreRes.data.verifiedCleanups, 1);
  } finally {
    server.close();
  }
});
