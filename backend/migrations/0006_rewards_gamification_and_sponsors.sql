-- CleanSpot Migration 0006: Rewards, Immutable Points Ledger, Badges, Challenges, Streaks, Sponsors

create table if not exists public.sponsorship_campaigns (
  id uuid primary key default gen_random_uuid(),
  sponsor_id uuid not null references public.sponsors(id) on delete cascade,
  title text not null,
  description text not null default '',
  neighbourhood_id uuid references public.neighbourhoods(id) on delete set null,
  budget_amount numeric(12,2) not null check (budget_amount >= 0),
  currency char(3) not null default 'INR',
  status text not null default 'pending_approval' check (status in ('pending_approval', 'active', 'completed', 'paused')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  approved_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  check (ends_at > starts_at)
);

create trigger trg_sponsorship_campaigns_updated_at
before update on public.sponsorship_campaigns
for each row execute function public.set_updated_at();

create table if not exists public.rewards (
  id uuid primary key default gen_random_uuid(),
  sponsor_id uuid references public.sponsors(id) on delete set null,
  title text not null,
  description text not null default '',
  points_cost integer not null check (points_cost > 0),
  stock_remaining integer check (stock_remaining is null or stock_remaining >= 0),
  is_active boolean not null default false,
  approved_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_rewards_updated_at
before update on public.rewards
for each row execute function public.set_updated_at();

create table if not exists public.points_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  tx_type public.reward_tx_type not null,
  points_delta integer not null check (points_delta <> 0),
  balance_after integer not null check (balance_after >= 0),
  reference_type text not null,
  reference_id uuid,
  idempotency_key text unique not null,
  reason text not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_points_ledger_user on public.points_ledger(user_id, created_at desc);

create table if not exists public.reward_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  reward_id uuid not null references public.rewards(id) on delete restrict,
  ledger_entry_id uuid not null references public.points_ledger(id) on delete restrict,
  points_spent integer not null check (points_spent > 0),
  redemption_code text unique not null,
  status text not null default 'issued' check (status in ('issued', 'redeemed', 'cancelled', 'reversed')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_reward_transactions_updated_at
before update on public.reward_transactions
for each row execute function public.set_updated_at();

create table if not exists public.badges (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  name text not null,
  description text not null,
  icon_name text not null default 'leaf',
  rule_type text not null,
  rule_threshold integer not null default 1 check (rule_threshold > 0),
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.user_badges (
  user_id uuid not null references public.profiles(id) on delete cascade,
  badge_id uuid not null references public.badges(id) on delete cascade,
  awarded_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, badge_id)
);

create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  neighbourhood_id uuid references public.neighbourhoods(id) on delete set null,
  sponsorship_campaign_id uuid references public.sponsorship_campaigns(id) on delete set null,
  target_cleanups integer not null default 10 check (target_cleanups > 0),
  bonus_points integer not null default 150 check (bonus_points >= 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  check (ends_at > starts_at)
);

create trigger trg_challenges_updated_at
before update on public.challenges
for each row execute function public.set_updated_at();

create table if not exists public.challenge_participants (
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  progress_count integer not null default 0 check (progress_count >= 0),
  completed_at timestamptz,
  joined_at timestamptz not null default timezone('utc', now()),
  primary key (challenge_id, user_id)
);

create table if not exists public.streaks (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  current_streak_days integer not null default 0 check (current_streak_days >= 0),
  longest_streak_days integer not null default 0 check (longest_streak_days >= 0),
  last_verified_activity_date date,
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_streaks_updated_at
before update on public.streaks
for each row execute function public.set_updated_at();
