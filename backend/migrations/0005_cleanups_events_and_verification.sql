-- CleanSpot Migration 0005: Cleanups, Assignments, Evidence, Verifications, Events

create table if not exists public.cleanup_tasks (
  id uuid primary key default gen_random_uuid(),
  report_id uuid unique not null references public.reports(id) on delete cascade,
  title text not null,
  instructions text not null default '',
  safety_warning text not null default '',
  is_exclusive boolean not null default true,
  max_volunteers integer not null default 1 check (max_volunteers > 0),
  claimed_by_user_id uuid references public.profiles(id) on delete set null,
  claimed_by_team_id uuid references public.teams(id) on delete set null,
  claimed_by_ngo_id uuid references public.ngos(id) on delete set null,
  claimed_at timestamptz,
  deadline_at timestamptz,
  status public.cleanup_task_status not null default 'open',
  points_reward integer not null default 100 check (points_reward >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_cleanup_tasks_status on public.cleanup_tasks(status);

create trigger trg_cleanup_tasks_updated_at
before update on public.cleanup_tasks
for each row execute function public.set_updated_at();

create table if not exists public.cleanup_assignments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.cleanup_tasks(id) on delete cascade,
  volunteer_id uuid not null references public.profiles(id) on delete cascade,
  assigned_by uuid references public.profiles(id) on delete set null,
  role_in_task text not null default 'volunteer' check (role_in_task in ('lead', 'volunteer', 'supervisor')),
  status text not null default 'accepted' check (status in ('accepted', 'active', 'completed', 'withdrawn')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (task_id, volunteer_id)
);

create trigger trg_cleanup_assignments_updated_at
before update on public.cleanup_assignments
for each row execute function public.set_updated_at();

create table if not exists public.cleanup_evidence (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.cleanup_tasks(id) on delete cascade,
  submitted_by uuid not null references public.profiles(id) on delete restrict,
  phase public.evidence_phase not null,
  media_type text not null check (media_type in ('image', 'video')),
  storage_path text not null,
  mime_type text not null,
  file_size_bytes integer not null check (file_size_bytes > 0),
  sha256_hash text not null,
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  captured_at timestamptz,
  notes text not null default '',
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_cleanup_evidence_task on public.cleanup_evidence(task_id);
create index if not exists idx_cleanup_evidence_sha256 on public.cleanup_evidence(sha256_hash);

create table if not exists public.cleanup_verifications (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.cleanup_tasks(id) on delete cascade,
  report_id uuid not null references public.reports(id) on delete cascade,
  verifier_id uuid references public.profiles(id) on delete set null,
  ai_same_location boolean,
  ai_waste_reduced boolean,
  ai_confidence numeric(5,4) check (ai_confidence between 0 and 1),
  evidence_reused_flag boolean not null default false,
  decision public.verification_decision not null default 'pending',
  decision_notes text not null default '',
  certificate_code text unique,
  verified_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_cleanup_verifications_task on public.cleanup_verifications(task_id);

create trigger trg_cleanup_verifications_updated_at
before update on public.cleanup_verifications
for each row execute function public.set_updated_at();

create table if not exists public.cleanup_events (
  id uuid primary key default gen_random_uuid(),
  organizer_user_id uuid not null references public.profiles(id) on delete restrict,
  ngo_id uuid references public.ngos(id) on delete set null,
  neighbourhood_id uuid references public.neighbourhoods(id) on delete set null,
  title text not null,
  description text not null default '',
  address text not null,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  volunteer_capacity integer not null default 25 check (volunteer_capacity > 0),
  status text not null default 'upcoming' check (status in ('upcoming', 'active', 'completed', 'cancelled')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  check (ends_at > starts_at)
);

create trigger trg_cleanup_events_updated_at
before update on public.cleanup_events
for each row execute function public.set_updated_at();

create table if not exists public.event_participants (
  event_id uuid not null references public.cleanup_events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  team_id uuid references public.teams(id) on delete set null,
  rsvp_status text not null default 'registered' check (rsvp_status in ('registered', 'attended', 'cancelled')),
  checked_in_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  primary key (event_id, user_id)
);
