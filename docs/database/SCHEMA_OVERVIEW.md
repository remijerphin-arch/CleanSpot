# CleanSpot Database Schema & RLS Overview

Target Supabase Project: `https://ojefbqmzbmopewpujlpk.supabase.co` (Ref: `ojefbqmzbmopewpujlpk`)

## Migration Order (`backend/migrations/`)

1. `0001_extensions_and_enums.sql` — `pgcrypto`, RBAC role enum, 11 waste categories, 14-state report lifecycle enum, hazard levels, verification/reward enums, and 6 supported locales.
2. `0002_identity_and_rbac.sql` — `roles`, `permissions`, `role_permissions`, `profiles`, `user_roles`, `user_verifications`, plus `current_user_has_role` and `current_user_has_permission`.
3. `0003_organizations_and_geography.sql` — `neighbourhoods`, `ngos`, `authorities`, `sponsors`, `teams`, `team_members`, `adopted_locations`, `recycling_partners`.
4. `0004_reporting_and_ai.sql` — `hotspots`, `reports`, `report_images`, `report_ai_results`, `report_status_history`.
5. `0005_cleanups_events_and_verification.sql` — `cleanup_tasks`, `cleanup_assignments`, `cleanup_evidence`, `cleanup_verifications`, `cleanup_events`, `event_participants`.
6. `0006_rewards_gamification_and_sponsors.sql` — `sponsorship_campaigns`, `rewards`, `points_ledger`, `reward_transactions`, `badges`, `user_badges`, `challenges`, `challenge_participants`, `streaks`.
7. `0007_community_notifications_and_analytics.sql` — `notifications`, `conversations`, `conversation_participants`, `messages`, `social_posts`, `comments`, `reactions`, `feedback`, `moderation_actions`, `cleanliness_scores`, `impact_reports`, `audit_logs`.
8. `0008_rls_policies.sql` — Row Level Security across every table. Citizens cannot mutate `points_balance`, `points_ledger`, or `report.status` directly. Sponsors cannot touch cleanup verifications or user rewards.
9. `0009_functions_and_triggers.sql` — Append-only `points_ledger` trigger, strict report state transition trigger (`trg_enforce_report_status_transition`), atomic `claim_cleanup_task` RPC, and idempotent `credit_points_atomic` RPC.

## Applying Migrations (After Review)

Using `psql` (see `scripts/database/apply-migrations.ps1`):

```powershell
$env:SUPABASE_DB_URL="postgresql://postgres:<DB_PASSWORD>@db.ojefbqmzbmopewpujlpk.supabase.co:5432/postgres"
.\scripts\database\apply-migrations.ps1 -IncludeDevSeed
```

Or via Supabase CLI (`supabase link --project-ref ojefbqmzbmopewpujlpk` then `supabase db push` pointing at `backend/migrations`).
