-- CleanSpot Migration 0002: Identity, Profiles, Roles, Permissions, and Verifications

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  key public.role_key unique not null,
  name text not null,
  description text not null default '',
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.permissions (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  description text not null default '',
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.role_permissions (
  role_id uuid not null references public.roles(id) on delete cascade,
  permission_id uuid not null references public.permissions(id) on delete cascade,
  created_at timestamptz not null default timezone('utc', now()),
  primary key (role_id, permission_id)
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  display_name text not null,
  avatar_url text,
  phone text,
  preferred_locale public.supported_locale not null default 'en',
  home_latitude double precision check (home_latitude between -90 and 90),
  home_longitude double precision check (home_longitude between -180 and 180),
  primary_role public.role_key not null default 'citizen',
  is_verified boolean not null default false,
  is_suspended boolean not null default false,
  points_balance integer not null default 0 check (points_balance >= 0),
  verified_cleanups_count integer not null default 0 check (verified_cleanups_count >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_profiles_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

create table if not exists public.user_roles (
  user_id uuid not null references public.profiles(id) on delete cascade,
  role_id uuid not null references public.roles(id) on delete cascade,
  granted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, role_id)
);

create table if not exists public.user_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  verification_type text not null check (verification_type in ('email', 'phone', 'government_id', 'ngo_credentials', 'authority_badge')),
  status public.org_approval_status not null default 'pending',
  evidence_reference text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_user_verifications_user on public.user_verifications(user_id);

create trigger trg_user_verifications_updated_at
before update on public.user_verifications
for each row execute function public.set_updated_at();

-- Helper RBAC SQL functions used in RLS and server-side checks
create or replace function public.current_user_has_role(target_role public.role_key)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and not p.is_suspended
      and (
        p.primary_role = target_role
        or exists (
          select 1
          from public.user_roles ur
          join public.roles r on r.id = ur.role_id
          where ur.user_id = p.id and r.key = target_role
        )
      )
  );
$$;

create or replace function public.current_user_has_permission(target_perm text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    join public.roles r on r.key = p.primary_role
    join public.role_permissions rp on rp.role_id = r.id
    join public.permissions perm on perm.id = rp.permission_id
    where p.id = auth.uid()
      and not p.is_suspended
      and perm.code = target_perm
  )
  or exists (
    select 1
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    join public.role_permissions rp on rp.role_id = ur.role_id
    join public.permissions perm on perm.id = rp.permission_id
    where ur.user_id = auth.uid()
      and not p.is_suspended
      and perm.code = target_perm
  );
$$;
