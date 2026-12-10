# CleanSpot migration review

Reviewed on 2026-12-10. No migration was executed, no Supabase project was contacted, and `supabase db push` was not run.

## Decision

**Do not apply 0001--0009 to production as-is.** The DDL ordering, foreign-key graph, checks, and primary indexes are generally sound, but the security-definer RPCs are publicly executable by default and trust caller-supplied identities. This is a critical authorization vulnerability.

## Per-migration review

| Migration | Result | Notes |
| --- | --- | --- |
| 0001 extensions/enums | Pass | `pgcrypto` precedes UUID defaults; enum definitions are idempotent. |
| 0002 identity/RBAC | Needs correction | Profile trigger and FK ordering are sound. RBAC helper functions use `security definer` with a safe `search_path`, but explicit function ownership/revocation is absent. |
| 0003 organisations/geography | Pass | Relationships, latitude/longitude checks, and update triggers are consistent. |
| 0004 reporting/AI | Needs correction | Report/image/AI/history relationships and indexes are valid. Add latitude/longitude checks to image EXIF columns for consistency. |
| 0005 cleanups | Needs correction | Task/report uniqueness and evidence constraints are sound. Add an exclusive-claim consistency constraint or enforce it in the claim RPC; assignments are otherwise permitted beyond `max_volunteers`. |
| 0006 rewards | Needs correction | Ledger idempotency key and append-only design are good. `reference_id uuid` is compatible with the repository. Reward transaction creation is not implemented by the current repository interface. |
| 0007 community/audit | Pass with policy gap | Tables, FKs, checks and indexes are valid; writes required by backend notifications/auditing have no RLS policy/RPC. |
| 0008 RLS | Blocker | Policies intentionally deny many backend workflow writes, but corresponding safe RPCs do not exist. The blanket loop enables RLS on every current public table, which is fragile for future extension-owned tables. |
| 0009 functions/triggers | Critical blocker | Lifecycle trigger is valid. `claim_cleanup_task` and `credit_points_atomic` are `security definer`, do not check `auth.uid()`, and accept arbitrary `p_user_id` / `p_actor_id`; callers can impersonate users or credit/debit their wallets. Default PostgreSQL function EXECUTE is PUBLIC unless revoked. |

## Required SQL corrections (apply as a new reviewed migration, never by editing applied files)

1. Revoke default RPC execution and grant only authenticated callers after each function is safe:

```sql
revoke all on function public.claim_cleanup_task(uuid, uuid, uuid, uuid) from public;
revoke all on function public.credit_points_atomic(uuid, public.reward_tx_type, integer, text, uuid, text, text, uuid) from public;
grant execute on function public.claim_cleanup_task(uuid, uuid, uuid, uuid) to authenticated;
grant execute on function public.credit_points_atomic(uuid, public.reward_tx_type, integer, text, uuid, text, text, uuid) to authenticated;
```

2. At the start of `claim_cleanup_task`, require `auth.uid() = p_user_id`, reject suspended users, and verify volunteer/NGO/authority eligibility plus team/NGO membership. Do not trust `p_team_id` or `p_ngo_id` merely because it was supplied.

3. At the start of `credit_points_atomic`, require `auth.uid() = p_actor_id`; allow credits only to moderator/authority/admin roles and restrict debits to the account owner or an approved redemption RPC. Enforce allowed `tx_type`/reference combinations. A general-purpose public credit RPC is not safe.

4. Replace direct backend writes blocked by 0008 with narrowly scoped RPCs for report creation (report/images/AI/history in one transaction), official report transitions, evidence submission, verification, notifications and audit logging. Each must use `security definer`, `set search_path = public`, identity/role checks, and explicit execute grants. The repository deliberately sends the user JWT and does not use a service-role key, so it will surface these denials until those RPCs exist.

5. Add `for update` RLS policies only for fields safely editable by the caller, or prefer RPCs. In particular, there are currently no policies permitting `reports`, `cleanup_tasks`, or `cleanup_verifications` transitions, no notification insert policy, and no audit-log insert policy.

6. Replace the 0008 dynamic RLS loop with an explicit table list (or ensure it runs only on application-owned tables). Add `force row level security` only after all owner/service operational paths have been deliberately tested.

7. Add `check (exif_latitude between -90 and 90)` and `check (exif_longitude between -180 and 180)` to `report_images`; optionally add analogous lifecycle constraints for task claims. Add an index on `cleanup_assignments(volunteer_id)` if volunteer work queues are queried.

## Repository compatibility

`SupabaseCleanSpotRepository` maps the schema's snake_case columns to the shared domain types, uses the JWT passed from the HTTP request, and invokes `claim_cleanup_task` and `credit_points_atomic` rather than reimplementing their concurrency logic. It never constructs a service-role client. Reads that RLS permits work after deployment; the write flows listed above require the correction migration before they can work under RLS.

## Apply only after approval

Review the correction migration in a non-production Supabase project first. Then set a local, uncommitted `SUPABASE_DB_URL` and run:

```powershell
$env:SUPABASE_DB_URL = 'postgresql://postgres:<PASSWORD>@db.<PROJECT-REF>.supabase.co:5432/postgres?sslmode=require'
.\scripts\database\apply-migrations.ps1
# Development/reference data only; do not use against production unless intentionally desired:
.\scripts\database\apply-migrations.ps1 -IncludeDevSeed
```

Do not use `-IncludeDevSeed` in production: it creates reference roles, permissions and badges but is not an authorization assignment seed. Required runtime variables are `APP_ENV=production`, `CLEANSPOT_REPOSITORY_DRIVER=supabase`, `SUPABASE_URL`, and `SUPABASE_PUBLISHABLE_KEY` (or a supported client anon-key variable). `SUPABASE_SERVICE_ROLE_KEY` is not required by this backend repository and must remain server-only if another operational tool needs it.

## Risks

- Applying the uncorrected security-definer RPCs enables privilege escalation and arbitrary point ledger mutations.
- Migration application creates schema objects and can fail partway only if executed as separate `psql` files; take a backup and apply to staging first.
- The seed is additive, but does write data; skip it in production unless reviewed.
- Existing tables/data are not dropped by 0001--0009, but later constraint/RLS changes can interrupt application traffic if not staged.
