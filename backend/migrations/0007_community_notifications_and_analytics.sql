-- CleanSpot Migration 0007: Community, Messaging, Notifications, Moderation, Scoring, Audit Logs

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  notification_type text not null,
  title text not null,
  body text not null,
  channel public.notification_channel not null default 'in_app',
  reference_type text,
  reference_id uuid,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_notifications_user_unread on public.notifications(user_id, is_read, created_at desc);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  topic text not null default '',
  team_id uuid references public.teams(id) on delete set null,
  report_id uuid references public.reports(id) on delete set null,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.conversation_participants (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default timezone('utc', now()),
  primary key (conversation_id, user_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete restrict,
  body text not null check (char_length(body) > 0 and char_length(body) <= 4000),
  is_flagged boolean not null default false,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_messages_conv on public.messages(conversation_id, created_at asc);

create table if not exists public.social_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  neighbourhood_id uuid references public.neighbourhoods(id) on delete set null,
  cleanup_task_id uuid references public.cleanup_tasks(id) on delete set null,
  body text not null check (char_length(body) > 0 and char_length(body) <= 3000),
  media_paths text[] not null default '{}',
  is_hidden boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_social_posts_updated_at
before update on public.social_posts
for each row execute function public.set_updated_at();

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.social_posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) > 0 and char_length(body) <= 1500),
  is_hidden boolean not null default false,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.reactions (
  post_id uuid not null references public.social_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  reaction_type text not null check (reaction_type in ('applaud', 'leaf', 'support')),
  created_at timestamptz not null default timezone('utc', now()),
  primary key (post_id, user_id, reaction_type)
);

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  category text not null check (category in ('bug', 'feature', 'abuse_report', 'fraud_tip', 'general')),
  subject text not null,
  message text not null,
  status text not null default 'open' check (status in ('open', 'in_review', 'resolved', 'dismissed')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_feedback_updated_at
before update on public.feedback
for each row execute function public.set_updated_at();

create table if not exists public.moderation_actions (
  id uuid primary key default gen_random_uuid(),
  moderator_id uuid not null references public.profiles(id) on delete restrict,
  target_type text not null check (target_type in ('report', 'cleanup_verification', 'social_post', 'comment', 'user', 'message')),
  target_id uuid not null,
  action text not null check (action in ('hide', 'warn', 'suspend', 'reject', 'escalate', 'restore')),
  reason text not null,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.cleanliness_scores (
  id uuid primary key default gen_random_uuid(),
  scope_type text not null check (scope_type in ('location', 'street', 'neighbourhood', 'city')),
  scope_id uuid,
  scope_label text not null,
  score numeric(5,2) not null check (score between 0 and 100),
  total_reports integer not null default 0,
  verified_cleanups integer not null default 0,
  unresolved_hotspots integer not null default 0,
  reopened_reports integer not null default 0,
  avg_resolution_hours numeric(8,2),
  formula_breakdown jsonb not null default '{}'::jsonb,
  computed_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_cleanliness_scores_scope on public.cleanliness_scores(scope_type, scope_id, computed_at desc);

create table if not exists public.impact_reports (
  id uuid primary key default gen_random_uuid(),
  generated_by uuid references public.profiles(id) on delete set null,
  scope_type text not null check (scope_type in ('neighbourhood', 'ngo', 'authority', 'sponsor_campaign', 'platform')),
  scope_id uuid,
  period_start timestamptz not null,
  period_end timestamptz not null,
  metrics jsonb not null default '{}'::jsonb,
  export_storage_path text,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_role public.role_key,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  ip_address inet,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_audit_logs_entity on public.audit_logs(entity_type, entity_id, created_at desc);
