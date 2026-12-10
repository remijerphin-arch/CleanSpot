-- CleanSpot Migration 0004: Garbage Reporting, Images, AI Results, Hotspots, and Lifecycle Audit

create table if not exists public.hotspots (
  id uuid primary key default gen_random_uuid(),
  neighbourhood_id uuid references public.neighbourhoods(id) on delete set null,
  center_latitude double precision not null check (center_latitude between -90 and 90),
  center_longitude double precision not null check (center_longitude between -180 and 180),
  radius_meters integer not null default 75 check (radius_meters > 0),
  report_count integer not null default 0 check (report_count >= 0),
  reopened_count integer not null default 0 check (reopened_count >= 0),
  current_severity public.report_severity not null default 'medium',
  is_recurring boolean not null default false,
  last_reported_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_hotspots_coords on public.hotspots(center_latitude, center_longitude);

create trigger trg_hotspots_updated_at
before update on public.hotspots
for each row execute function public.set_updated_at();

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete restrict,
  neighbourhood_id uuid references public.neighbourhoods(id) on delete set null,
  hotspot_id uuid references public.hotspots(id) on delete set null,
  assigned_authority_id uuid references public.authorities(id) on delete set null,
  assigned_ngo_id uuid references public.ngos(id) on delete set null,
  assigned_team_id uuid references public.teams(id) on delete set null,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  address text not null default '',
  waste_category public.waste_category not null,
  hazard_level public.hazard_level not null default 'standard',
  severity public.report_severity not null default 'medium',
  description text not null default '',
  status public.report_status not null default 'NEW',
  duplicate_of_report_id uuid references public.reports(id) on delete set null,
  requires_human_review boolean not null default false,
  escalated_to_authority boolean not null default false,
  verified_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_reports_status on public.reports(status);
create index if not exists idx_reports_coords on public.reports(latitude, longitude);
create index if not exists idx_reports_reporter on public.reports(reporter_id);
create index if not exists idx_reports_hotspot on public.reports(hotspot_id);

create trigger trg_reports_updated_at
before update on public.reports
for each row execute function public.set_updated_at();

create table if not exists public.report_images (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  uploader_id uuid not null references public.profiles(id) on delete restrict,
  storage_path text not null,
  mime_type text not null,
  file_size_bytes integer not null check (file_size_bytes > 0),
  width_px integer check (width_px > 0),
  height_px integer check (height_px > 0),
  sha256_hash text not null,
  perceptual_hash text,
  exif_latitude double precision,
  exif_longitude double precision,
  captured_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_report_images_report on public.report_images(report_id);
create index if not exists idx_report_images_sha256 on public.report_images(sha256_hash);

create table if not exists public.report_ai_results (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  provider_name text not null,
  is_configured boolean not null default false,
  image_validity_passed boolean not null default true,
  manipulation_risk text not null default 'unknown' check (manipulation_risk in ('low', 'medium', 'high', 'unknown')),
  synthetic_classification text not null default 'unverified' check (synthetic_classification in ('likely_real', 'uncertain', 'likely_synthetic', 'unverified')),
  synthetic_confidence numeric(5,4) check (synthetic_confidence between 0 and 1),
  waste_detected boolean,
  predicted_category public.waste_category,
  classification_confidence numeric(5,4) check (classification_confidence between 0 and 1),
  duplicate_score numeric(5,4) check (duplicate_score between 0 and 1),
  duplicate_candidate_report_id uuid references public.reports(id) on delete set null,
  review_recommendation text not null default 'human_review_required' check (review_recommendation in ('auto_pass', 'human_review_required', 'reject_candidate')),
  raw_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_report_ai_results_report on public.report_ai_results(report_id);

create table if not exists public.report_status_history (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  from_status public.report_status,
  to_status public.report_status not null,
  changed_by uuid references public.profiles(id) on delete set null,
  reason text not null default '',
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_report_status_history_report on public.report_status_history(report_id);
