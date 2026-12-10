import test from 'node:test';
import assert from 'node:assert/strict';
import { SupabaseHttpClient } from '../../integrations/supabase/rest-client.ts';
import { SupabaseCleanSpotRepository } from '../../backend/database/supabase-repository.ts';

const originalFetch = globalThis.fetch;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

test('Supabase repository sends the request JWT and maps profile rows', async () => {
  let url = '';
  let authorization = '';
  globalThis.fetch = async (input, init) => {
    url = String(input);
    authorization = new Headers(init?.headers).get('Authorization') ?? '';
    return json([{ id: 'u1', full_name: 'User One', display_name: 'One', avatar_url: null, phone: null, preferred_locale: 'en', home_latitude: null, home_longitude: null, primary_role: 'citizen', is_verified: false, is_suspended: false, points_balance: 4, verified_cleanups_count: 0, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }]);
  };
  try {
    const repo = new SupabaseCleanSpotRepository(new SupabaseHttpClient({ url: 'https://example.test', apiKey: 'anon' })).forAccessToken!('user-jwt');
    const result = await repo.getProfileById('u1');
    assert.equal(result?.pointsBalance, 4);
    assert.equal(authorization, 'Bearer user-jwt');
    assert.match(url, /\/profiles\?/);
  } finally { globalThis.fetch = originalFetch; }
});

test('Supabase repository uses atomic RPCs for claims and reward credits', async () => {
  const urls: string[] = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    urls.push(url);
    if (url.includes('claim_cleanup_task')) return json({ id: 't1', report_id: 'r1', title: 'Cleanup', instructions: '', safety_warning: '', is_exclusive: true, max_volunteers: 1, claimed_by_user_id: 'u1', claimed_by_team_id: null, claimed_by_ngo_id: null, claimed_at: '2026-01-01T00:00:00Z', deadline_at: null, status: 'claimed', points_reward: 100, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' });
    return json({ id: 'l1', user_id: 'u1', tx_type: 'verified_cleanup_credit', points_delta: 100, balance_after: 100, reference_type: 'cleanup_task', reference_id: 't1', idempotency_key: 'k1', reason: 'verified', created_by: 'mod', created_at: '2026-01-01T00:00:00Z' });
  };
  try {
    const repo = new SupabaseCleanSpotRepository(new SupabaseHttpClient({ url: 'https://example.test', apiKey: 'anon' }), 'jwt');
    assert.equal((await repo.claimCleanupTaskAtomic({ taskId: 't1', userId: 'u1' })).status, 'claimed');
    assert.equal((await repo.creditPointsAtomic({ userId: 'u1', txType: 'verified_cleanup_credit', pointsDelta: 100, referenceType: 'cleanup_task', referenceId: 't1', idempotencyKey: 'k1', reason: 'verified', actorId: 'mod' })).balanceAfter, 100);
    assert.ok(urls.some(url => url.includes('/rpc/claim_cleanup_task')));
    assert.ok(urls.some(url => url.includes('/rpc/credit_points_atomic')));
  } finally { globalThis.fetch = originalFetch; }
});

test('Supabase RLS denials become FORBIDDEN repository errors', async () => {
  globalThis.fetch = async () => new Response('new row violates row-level security policy', { status: 401 });
  try {
    const repo = new SupabaseCleanSpotRepository(new SupabaseHttpClient({ url: 'https://example.test', apiKey: 'anon' }), 'jwt');
    await assert.rejects(() => repo.getProfileById('u1'), /^Error: FORBIDDEN:/);
  } finally { globalThis.fetch = originalFetch; }
});
