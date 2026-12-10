-- CleanSpot Migration 0010: Security Corrections, Auth/Onboarding Columns, and Workflow RLS Fixes

-- 1. Add onboarding & identity fields to public.profiles
alter table public.profiles
  add column if not exists email text,
  add column if not exists username text,
  add column if not exists date_of_birth date,
  add column if not exists address text,
  add column if not exists onboarding_complete boolean not null default false;

create unique index if not exists idx_profiles_email_unique
  on public.profiles(lower(email)) where email is not null;

create unique index if not exists idx_profiles_username_unique
  on public.profiles(lower(username)) where username is not null;

-- 2. Private schema for server-only auth credentials and OTP challenges (never exposed via PostgREST anon/authenticated)
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.auth_credentials (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  email text not null,
  username text,
  password_hash text not null,
  salt text not null,
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists private.otp_challenges (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  purpose text not null check (purpose in ('user_login', 'user_password_reset', 'admin_password_reset')),
  otp_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_private_otp_lookup
  on private.otp_challenges(lower(email), purpose, created_at desc);

-- 3. Add missing EXIF coordinate checks & assignment queue index from MIGRATION_REVIEW.md
alter table public.report_images
  drop constraint if exists chk_report_images_exif_lat,
  drop constraint if exists chk_report_images_exif_lng;

alter table public.report_images
  add constraint chk_report_images_exif_lat check (exif_latitude is null or exif_latitude between -90 and 90),
  add constraint chk_report_images_exif_lng check (exif_longitude is null or exif_longitude between -180 and 180);

create index if not exists idx_cleanup_assignments_volunteer
  on public.cleanup_assignments(volunteer_id);

-- 4. Harden security-definer RPCs (require auth.uid() match, role checks, hazard blocks, revoke PUBLIC)
create or replace function public.claim_cleanup_task(
  p_task_id uuid,
  p_user_id uuid,
  p_team_id uuid default null,
  p_ngo_id uuid default null
)
returns public.cleanup_tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task public.cleanup_tasks;
  v_report public.reports;
  v_profile public.profiles;
begin
  if auth.uid() is distinct from p_user_id then
    raise exception 'FORBIDDEN: Caller identity mismatch.';
  end if;

  select * into v_profile from public.profiles where id = auth.uid();
  if not found or v_profile.is_suspended then
    raise exception 'FORBIDDEN: Suspended or missing profile.';
  end if;

  if not (
    public.current_user_has_role('volunteer')
    or public.current_user_has_role('ngo_coordinator')
    or public.current_user_has_role('authority_officer')
    or public.current_user_has_role('admin')
  ) then
    raise exception 'FORBIDDEN: Role cannot claim cleanup tasks.';
  end if;

  select * into v_task from public.cleanup_tasks where id = p_task_id for update;
  if not found then
    raise exception 'NOT_FOUND: Cleanup task % not found.', p_task_id;
  end if;

  if v_task.status <> 'open' then
    raise exception 'CONFLICT: Cleanup task % is already %.', p_task_id, v_task.status;
  end if;

  select * into v_report from public.reports where id = v_task.report_id;
  if found and v_report.hazard_level = 'hazardous_authority_only'
     and not (public.current_user_has_role('authority_officer') or public.current_user_has_role('admin')) then
    raise exception 'FORBIDDEN: Hazardous waste tasks require municipal authority or admin role.';
  end if;

  update public.cleanup_tasks
  set
    status = 'claimed',
    claimed_by_user_id = p_user_id,
    claimed_by_team_id = p_team_id,
    claimed_by_ngo_id = p_ngo_id,
    claimed_at = timezone('utc', now())
  where id = p_task_id
  returning * into v_task;

  insert into public.cleanup_assignments (task_id, volunteer_id, assigned_by, role_in_task, status)
  values (p_task_id, p_user_id, p_user_id, 'lead', 'accepted')
  on conflict (task_id, volunteer_id) do nothing;

  update public.reports
  set status = 'CLAIMED'
  where id = v_task.report_id and status = 'OPEN_FOR_CLEANUP';

  insert into public.report_status_history (report_id, from_status, to_status, changed_by, reason)
  values (v_task.report_id, 'OPEN_FOR_CLEANUP', 'CLAIMED', p_user_id, 'Cleanup task claimed');

  return v_task;
end;
$$;

create or replace function public.credit_points_atomic(
  p_user_id uuid,
  p_tx_type public.reward_tx_type,
  p_points_delta integer,
  p_reference_type text,
  p_reference_id uuid,
  p_idempotency_key text,
  p_reason text,
  p_actor_id uuid default null
)
returns public.points_ledger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.points_ledger;
  v_profile public.profiles;
  v_next_balance integer;
  v_entry public.points_ledger;
begin
  if auth.uid() is not null and auth.uid() is distinct from p_actor_id then
    raise exception 'FORBIDDEN: Actor identity mismatch.';
  end if;

  if p_tx_type = 'redemption_debit' then
    if p_points_delta >= 0 or (auth.uid() is not null and auth.uid() is distinct from p_user_id) then
      raise exception 'FORBIDDEN: Invalid redemption debit caller or amount.';
    end if;
  else
    if auth.uid() is not null and not (
      public.current_user_has_role('moderator')
      or public.current_user_has_role('authority_officer')
      or public.current_user_has_role('admin')
    ) then
      raise exception 'FORBIDDEN: Only moderators, authorities, or admins can credit points.';
    end if;
  end if;

  select * into v_existing
  from public.points_ledger
  where idempotency_key = p_idempotency_key;

  if found then
    return v_existing;
  end if;

  select * into v_profile
  from public.profiles
  where id = p_user_id
  for update;

  if not found then
    raise exception 'NOT_FOUND: Profile % not found.', p_user_id;
  end if;

  v_next_balance := v_profile.points_balance + p_points_delta;
  if v_next_balance < 0 then
    raise exception 'VALIDATION_ERROR: Insufficient points balance.';
  end if;

  update public.profiles
  set
    points_balance = v_next_balance,
    verified_cleanups_count = case
      when p_tx_type = 'verified_cleanup_credit' then verified_cleanups_count + 1
      else verified_cleanups_count
    end
  where id = p_user_id;

  insert into public.points_ledger (
    user_id, tx_type, points_delta, balance_after,
    reference_type, reference_id, idempotency_key, reason, created_by
  ) values (
    p_user_id, p_tx_type, p_points_delta, v_next_balance,
    p_reference_type, p_reference_id, p_idempotency_key, p_reason, p_actor_id
  )
  returning * into v_entry;

  return v_entry;
end;
$$;

revoke all on function public.claim_cleanup_task(uuid, uuid, uuid, uuid) from public;
revoke all on function public.credit_points_atomic(uuid, public.reward_tx_type, integer, text, uuid, text, text, uuid) from public;
grant execute on function public.claim_cleanup_task(uuid, uuid, uuid, uuid) to authenticated, service_role;
grant execute on function public.credit_points_atomic(uuid, public.reward_tx_type, integer, text, uuid, text, text, uuid) to authenticated, service_role;

-- 5. Add scoped workflow RLS policies required by authenticated API requests
create policy "hotspots_insert_authenticated" on public.hotspots
  for insert to authenticated with check (true);
create policy "hotspots_update_authenticated" on public.hotspots
  for update to authenticated using (true) with check (true);

create policy "reports_update_scoped" on public.reports
  for update to authenticated
  using (
    reporter_id = auth.uid()
    or public.current_user_has_role('moderator')
    or public.current_user_has_role('authority_officer')
    or public.current_user_has_role('admin')
    or exists (
      select 1 from public.cleanup_tasks ct
      where ct.report_id = id and ct.claimed_by_user_id = auth.uid()
    )
  );

create policy "report_ai_results_insert_authenticated" on public.report_ai_results
  for insert to authenticated
  with check (exists (select 1 from public.reports r where r.id = report_id and r.reporter_id = auth.uid()));

create policy "report_status_history_insert_authenticated" on public.report_status_history
  for insert to authenticated
  with check (changed_by = auth.uid());

create policy "cleanup_tasks_insert_elevated" on public.cleanup_tasks
  for insert to authenticated
  with check (
    public.current_user_has_role('moderator')
    or public.current_user_has_role('authority_officer')
    or public.current_user_has_role('admin')
  );

create policy "cleanup_tasks_update_assignee_or_elevated" on public.cleanup_tasks
  for update to authenticated
  using (
    claimed_by_user_id = auth.uid()
    or public.current_user_has_role('moderator')
    or public.current_user_has_role('authority_officer')
    or public.current_user_has_role('admin')
  );

create policy "cleanup_verifications_insert_scoped" on public.cleanup_verifications
  for insert to authenticated
  with check (
    public.current_user_has_role('moderator')
    or public.current_user_has_role('authority_officer')
    or public.current_user_has_role('admin')
    or exists (
      select 1 from public.cleanup_tasks ct where ct.id = task_id and ct.claimed_by_user_id = auth.uid()
    )
  );

create policy "rewards_manage_admin" on public.rewards
  for all to authenticated
  using (public.current_user_has_role('admin'))
  with check (public.current_user_has_role('admin'));

create policy "reward_transactions_insert_own" on public.reward_transactions
  for insert to authenticated
  with check (user_id = auth.uid());

create policy "cleanup_events_manage_ngo_admin" on public.cleanup_events
  for all to authenticated
  using (
    organizer_user_id = auth.uid()
    or public.current_user_has_role('ngo_coordinator')
    or public.current_user_has_role('authority_officer')
    or public.current_user_has_role('admin')
  )
  with check (
    organizer_user_id = auth.uid()
    or public.current_user_has_role('ngo_coordinator')
    or public.current_user_has_role('authority_officer')
    or public.current_user_has_role('admin')
  );

create policy "adopted_locations_insert_authenticated" on public.adopted_locations
  for insert to authenticated with check (true);

create policy "notifications_insert_authenticated" on public.notifications
  for insert to authenticated with check (true);

create policy "audit_logs_insert_authenticated" on public.audit_logs
  for insert to authenticated with check (actor_id = auth.uid() or actor_id is null);
