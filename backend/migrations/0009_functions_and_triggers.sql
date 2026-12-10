-- CleanSpot Migration 0009: State-Transition Guards, Immutable Ledger Triggers, Atomic RPCs

-- 1. Immutable points ledger: prevent updates and deletes on financial/points history
create or replace function public.prevent_ledger_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'points_ledger is append-only; updates and deletes are prohibited';
end;
$$;

create trigger trg_points_ledger_immutable
before update or delete on public.points_ledger
for each row execute function public.prevent_ledger_mutation();

-- 2. Controlled report lifecycle transition enforcement
create or replace function public.is_valid_report_transition(
  p_from public.report_status,
  p_to public.report_status
)
returns boolean
language sql
immutable
as $$
  select case
    when p_from = 'NEW' and p_to in ('AI_REVIEW', 'CANCELLED', 'REJECTED') then true
    when p_from = 'AI_REVIEW' and p_to in ('VERIFIED', 'DUPLICATE', 'REJECTED') then true
    when p_from = 'VERIFIED' and p_to in ('OPEN_FOR_CLEANUP', 'REJECTED', 'DUPLICATE') then true
    when p_from = 'OPEN_FOR_CLEANUP' and p_to in ('CLAIMED', 'CANCELLED', 'DISPUTED') then true
    when p_from = 'CLAIMED' and p_to in ('CLEANING', 'OPEN_FOR_CLEANUP', 'CANCELLED') then true
    when p_from = 'CLEANING' and p_to in ('CLEANUP_SUBMITTED', 'OPEN_FOR_CLEANUP', 'DISPUTED') then true
    when p_from = 'CLEANUP_SUBMITTED' and p_to in ('VERIFICATION_PENDING', 'DISPUTED') then true
    when p_from = 'VERIFICATION_PENDING' and p_to in ('COMPLETED', 'DISPUTED', 'REJECTED', 'CLEANING') then true
    when p_from = 'COMPLETED' and p_to in ('REOPENED', 'DISPUTED') then true
    when p_from = 'DISPUTED' and p_to in ('OPEN_FOR_CLEANUP', 'VERIFICATION_PENDING', 'COMPLETED', 'REJECTED') then true
    when p_from = 'REOPENED' and p_to in ('OPEN_FOR_CLEANUP', 'CLAIMED') then true
    else false
  end;
$$;

create or replace function public.enforce_report_status_transition()
returns trigger
language plpgsql
as $$
begin
  if new.status is distinct from old.status then
    if not public.is_valid_report_transition(old.status, new.status) then
      raise exception 'Invalid report status transition from % to %', old.status, new.status;
    end if;

    if new.status = 'VERIFIED' and new.verified_at is null then
      new.verified_at = timezone('utc', now());
    end if;

    if new.status = 'COMPLETED' and new.completed_at is null then
      new.completed_at = timezone('utc', now());
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_enforce_report_status_transition
before update on public.reports
for each row execute function public.enforce_report_status_transition();

-- 3. Atomic exclusive cleanup claiming (prevents race condition double-claims)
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
begin
  select * into v_task
  from public.cleanup_tasks
  where id = p_task_id
  for update;

  if not found then
    raise exception 'Cleanup task % not found', p_task_id;
  end if;

  if v_task.status <> 'open' then
    raise exception 'Cleanup task % is already %', p_task_id, v_task.status;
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

-- 4. Atomic idempotent reward crediting for verified cleanups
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
    raise exception 'Profile % not found', p_user_id;
  end if;

  v_next_balance := v_profile.points_balance + p_points_delta;
  if v_next_balance < 0 then
    raise exception 'Insufficient points balance for user %', p_user_id;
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
