-- CleanSpot Migration 0003: Neighbourhoods, Organizations, Teams, Adopted Locations, Recycling Partners

create table if not exists public.neighbourhoods (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  city text not null,
  state_region text not null,
  country_code char(2) not null default 'IN',
  center_latitude double precision not null check (center_latitude between -90 and 90),
  center_longitude double precision not null check (center_longitude between -180 and 180),
  radius_meters integer not null default 2000 check (radius_meters > 0),
  boundary_geojson jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_neighbourhoods_city on public.neighbourhoods(city);

create trigger trg_neighbourhoods_updated_at
before update on public.neighbourhoods
for each row execute function public.set_updated_at();

create table if not exists public.ngos (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references public.profiles(id) on delete restrict,
  name text not null,
  registration_number text unique not null,
  description text not null default '',
  contact_email text not null,
  contact_phone text,
  website_url text,
  city text not null,
  approval_status public.org_approval_status not null default 'pending',
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_ngos_updated_at
before update on public.ngos
for each row execute function public.set_updated_at();

create table if not exists public.authorities (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid not null references public.profiles(id) on delete restrict,
  department_name text not null,
  municipality text not null,
  jurisdiction_code text unique not null,
  jurisdiction_geojson jsonb,
  contact_email text not null,
  approval_status public.org_approval_status not null default 'pending',
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_authorities_updated_at
before update on public.authorities
for each row execute function public.set_updated_at();

create table if not exists public.sponsors (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references public.profiles(id) on delete restrict,
  company_name text not null,
  industry text,
  csr_registration_id text,
  website_url text,
  contact_email text not null,
  approval_status public.org_approval_status not null default 'pending',
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_sponsors_updated_at
before update on public.sponsors
for each row execute function public.set_updated_at();

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  neighbourhood_id uuid references public.neighbourhoods(id) on delete set null,
  ngo_id uuid references public.ngos(id) on delete set null,
  captain_user_id uuid not null references public.profiles(id) on delete restrict,
  is_public boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_teams_updated_at
before update on public.teams
for each row execute function public.set_updated_at();

create table if not exists public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  member_role text not null default 'member' check (member_role in ('captain', 'coordinator', 'member')),
  joined_at timestamptz not null default timezone('utc', now()),
  primary key (team_id, user_id)
);

create table if not exists public.adopted_locations (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  street_or_area text not null,
  neighbourhood_id uuid references public.neighbourhoods(id) on delete set null,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  adopted_by_team_id uuid references public.teams(id) on delete set null,
  adopted_by_ngo_id uuid references public.ngos(id) on delete set null,
  inspection_frequency_days integer not null default 14 check (inspection_frequency_days > 0),
  last_inspected_at timestamptz,
  status text not null default 'active' check (status in ('available', 'active', 'paused', 'completed')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_adopted_locations_updated_at
before update on public.adopted_locations
for each row execute function public.set_updated_at();

create table if not exists public.recycling_partners (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  accepted_categories public.waste_category[] not null default '{}',
  address text not null,
  city text not null,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  operating_hours text,
  contact_phone text,
  is_verified boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_recycling_partners_updated_at
before update on public.recycling_partners
for each row execute function public.set_updated_at();
