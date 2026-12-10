-- CleanSpot Migration 0011: Server-Gated Auth Bridge RPCs, Schema Alignments, and Admin Provisioning Support

-- 1. Align domain columns across rewards, cleanup_events, adopted_locations, social_posts, sponsorship_campaigns
alter table public.rewards
  add column if not exists partner_name text not null default 'CleanSpot Partner',
  add column if not exists category text not null default 'voucher';

alter table public.cleanup_events
  add column if not exists organizer_ngo_name text not null default 'Community NGO';

alter table public.adopted_locations
  add column if not exists street_name text,
  add column if not exists neighbourhood text not null default 'City Ward',
  add column if not exists adopter_name text not null default 'Community Steward',
  add column if not exists adopted_by_user_id uuid references public.profiles(id) on delete set null,
  add column if not exists adopter_type text not null default 'citizen',
  add column if not exists cleanups_completed integer not null default 0;

alter table public.adopted_locations
  alter column title drop not null,
  alter column street_or_area drop not null;

alter table public.social_posts
  add column if not exists author_name text not null default 'CleanSpot Member',
  add column if not exists author_role public.role_key not null default 'citizen',
  add column if not exists title text not null default 'Community Update',
  add column if not exists tag text not null default 'cleanup_win',
  add column if not exists likes_count integer not null default 0;

alter table public.sponsorship_campaigns
  alter column sponsor_id drop not null;

alter table public.sponsorship_campaigns
  add column if not exists sponsor_name text not null default 'CSR Partner',
  add column if not exists neighbourhood_label text not null default 'Citywide',
  add column if not exists funded_cleanups_target integer not null default 25,
  add column if not exists funded_cleanups_completed integer not null default 0;

-- Allow authenticated users to create/applaud social posts and sponsor/admin campaigns under RLS
create policy "social_posts_update_likes" on public.social_posts
  for update to authenticated using (true) with check (true);

create policy "sponsorship_campaigns_insert_sponsor" on public.sponsorship_campaigns
  for insert to authenticated
  with check (public.current_user_has_role('sponsor_manager') or public.current_user_has_role('admin'));

-- 2. Private server secrets table (strictly inaccessible via PostgREST)
create table if not exists private.server_secrets (
  key text primary key,
  secret_val text not null,
  updated_at timestamptz not null default timezone('utc', now())
);

-- Helper to verify server secret inside SECURITY DEFINER auth RPCs
create or replace function private.assert_server_secret(p_secret text)
returns void
language plpgsql
security definer
set search_path = private, public
as $$
declare
  v_expected text;
begin
  select secret_val into v_expected from private.server_secrets where key = 'bridge_secret';
  if v_expected is null or p_secret is null or p_secret <> v_expected then
    raise exception 'FORBIDDEN: Invalid server auth bridge credential.';
  end if;
end;
$$;

-- 3. Store / replace OTP challenge
create or replace function public.rpc_auth_upsert_otp(
  p_server_secret text,
  p_email text,
  p_purpose text,
  p_otp_hash text,
  p_expires_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public, private
as $$
begin
  perform private.assert_server_secret(p_server_secret);
  delete from private.otp_challenges where lower(email) = lower(trim(p_email)) and purpose = p_purpose;
  insert into private.otp_challenges (email, purpose, otp_hash, expires_at, attempts)
  values (lower(trim(p_email)), p_purpose, p_otp_hash, p_expires_at, 0);
end;
$$;

-- 4. Verify user OTP, provision auth.users + public.profiles if new, and rotate internal auth.users password for JWT minting
create or replace function public.rpc_auth_verify_otp(
  p_server_secret text,
  p_email text,
  p_otp_hash text,
  p_bridge_password text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, auth, extensions
as $$
declare
  v_email text := lower(trim(p_email));
  v_chal private.otp_challenges;
  v_profile public.profiles;
  v_user_id uuid;
  v_has_creds boolean := false;
begin
  perform private.assert_server_secret(p_server_secret);

  select * into v_chal
  from private.otp_challenges
  where lower(email) = v_email and purpose = 'user_login'
  order by created_at desc
  limit 1;

  if not found then
    raise exception 'UNAUTHORIZED: No active OTP found. Request a new code.';
  end if;
  if timezone('utc', now()) > v_chal.expires_at then
    delete from private.otp_challenges where id = v_chal.id;
    raise exception 'UNAUTHORIZED: OTP has expired. Request a new code.';
  end if;
  if v_chal.attempts >= 5 then
    delete from private.otp_challenges where id = v_chal.id;
    raise exception 'RATE_LIMITED: Too many incorrect OTP attempts.';
  end if;
  if v_chal.otp_hash <> p_otp_hash then
    update private.otp_challenges set attempts = attempts + 1 where id = v_chal.id;
    raise exception 'UNAUTHORIZED: Invalid OTP code.';
  end if;

  delete from private.otp_challenges where id = v_chal.id;

  select * into v_profile from public.profiles where lower(email) = v_email limit 1;
  if found and v_profile.primary_role = 'admin' then
    raise exception 'FORBIDDEN: Admin accounts must sign in via the Admin Login gate.';
  end if;

  if not found then
    select id into v_user_id from auth.users where lower(email) = v_email limit 1;
    if v_user_id is null then
      v_user_id := gen_random_uuid();
      insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
        created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token
      ) values (
        '00000000-0000-0000-0000-000000000000',
        v_user_id,
        'authenticated',
        'authenticated',
        v_email,
        extensions.crypt(p_bridge_password, extensions.gen_salt('bf')),
        timezone('utc', now()),
        '{"provider":"email","providers":["email"]}'::jsonb,
        '{}'::jsonb,
        timezone('utc', now()),
        timezone('utc', now()),
        '', '', '', ''
      );
      insert into auth.identities (
        id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
      ) values (
        gen_random_uuid(),
        v_user_id,
        jsonb_build_object('sub', v_user_id::text, 'email', v_email),
        'email',
        v_user_id::text,
        timezone('utc', now()),
        timezone('utc', now()),
        timezone('utc', now())
      );
    else
      update auth.users
      set encrypted_password = extensions.crypt(p_bridge_password, extensions.gen_salt('bf')),
          email_confirmed_at = coalesce(email_confirmed_at, timezone('utc', now())),
          updated_at = timezone('utc', now())
      where id = v_user_id;
    end if;

    insert into public.profiles (
      id, email, full_name, display_name, primary_role, is_verified, onboarding_complete
    ) values (
      v_user_id, v_email, '', split_part(v_email, '@', 1), 'citizen', true, false
    )
    on conflict (id) do update set email = excluded.email, is_verified = true
    returning * into v_profile;
  else
    update auth.users
    set encrypted_password = extensions.crypt(p_bridge_password, extensions.gen_salt('bf')),
        email_confirmed_at = coalesce(email_confirmed_at, timezone('utc', now())),
        updated_at = timezone('utc', now())
    where id = v_profile.id;
  end if;

  select exists(select 1 from private.auth_credentials where user_id = v_profile.id) into v_has_creds;

  return jsonb_build_object(
    'profile', to_jsonb(v_profile),
    'needsOnboarding', (not v_profile.onboarding_complete or not v_has_creds)
  );
end;
$$;

-- 5. Complete user profile onboarding (name, password, DOB, address, role)
create or replace function public.rpc_auth_complete_onboarding(
  p_server_secret text,
  p_user_id uuid,
  p_full_name text,
  p_password text,
  p_dob date,
  p_address text,
  p_phone text,
  p_role public.role_key,
  p_locale public.supported_locale
)
returns public.profiles
language plpgsql
security definer
set search_path = public, private, extensions
as $$
declare
  v_profile public.profiles;
begin
  perform private.assert_server_secret(p_server_secret);

  if p_role = 'admin' or p_role = 'moderator' then
    raise exception 'FORBIDDEN: Role cannot be self-assigned.';
  end if;

  update public.profiles
  set
    full_name = trim(p_full_name),
    display_name = trim(p_full_name),
    date_of_birth = p_dob,
    address = trim(p_address),
    phone = nullif(trim(coalesce(p_phone, '')), ''),
    primary_role = p_role,
    preferred_locale = coalesce(p_locale, 'en'),
    onboarding_complete = true,
    updated_at = timezone('utc', now())
  where id = p_user_id and primary_role <> 'admin'
  returning * into v_profile;

  if not found then
    raise exception 'NOT_FOUND: User profile not found.';
  end if;

  insert into private.auth_credentials (user_id, email, username, password_hash, salt, updated_at)
  values (
    v_profile.id,
    coalesce(v_profile.email, ''),
    v_profile.username,
    extensions.crypt(p_password, extensions.gen_salt('bf')),
    'bcrypt',
    timezone('utc', now())
  )
  on conflict (user_id) do update set
    password_hash = excluded.password_hash,
    updated_at = excluded.updated_at;

  return v_profile;
end;
$$;

-- 6. User password login
create or replace function public.rpc_auth_verify_password(
  p_server_secret text,
  p_email text,
  p_password text,
  p_bridge_password text
)
returns public.profiles
language plpgsql
security definer
set search_path = public, private, auth, extensions
as $$
declare
  v_email text := lower(trim(p_email));
  v_profile public.profiles;
  v_creds private.auth_credentials;
begin
  perform private.assert_server_secret(p_server_secret);

  select * into v_profile from public.profiles where lower(email) = v_email limit 1;
  if not found then
    raise exception 'UNAUTHORIZED: Invalid email or password.';
  end if;
  if v_profile.primary_role = 'admin' then
    raise exception 'FORBIDDEN: Admin must sign in via the Admin Portal.';
  end if;

  select * into v_creds from private.auth_credentials where user_id = v_profile.id;
  if not found or extensions.crypt(p_password, v_creds.password_hash) <> v_creds.password_hash then
    raise exception 'UNAUTHORIZED: Invalid email or password.';
  end if;

  update auth.users
  set encrypted_password = extensions.crypt(p_bridge_password, extensions.gen_salt('bf')),
      updated_at = timezone('utc', now())
  where id = v_profile.id;

  return v_profile;
end;
$$;

-- 7. User password reset confirm
create or replace function public.rpc_auth_reset_user_password(
  p_server_secret text,
  p_email text,
  p_otp_hash text,
  p_new_password text
)
returns void
language plpgsql
security definer
set search_path = public, private, extensions
as $$
declare
  v_email text := lower(trim(p_email));
  v_chal private.otp_challenges;
  v_profile public.profiles;
begin
  perform private.assert_server_secret(p_server_secret);

  select * into v_chal from private.otp_challenges
  where lower(email) = v_email and purpose = 'user_password_reset'
  order by created_at desc limit 1;

  if not found or timezone('utc', now()) > v_chal.expires_at or v_chal.attempts >= 5 then
    raise exception 'UNAUTHORIZED: Password reset OTP missing or expired.';
  end if;
  if v_chal.otp_hash <> p_otp_hash then
    update private.otp_challenges set attempts = attempts + 1 where id = v_chal.id;
    raise exception 'UNAUTHORIZED: Invalid reset OTP.';
  end if;

  select * into v_profile from public.profiles where lower(email) = v_email and primary_role <> 'admin' limit 1;
  if not found then
    raise exception 'NOT_FOUND: User account not found.';
  end if;

  delete from private.otp_challenges where id = v_chal.id;

  insert into private.auth_credentials (user_id, email, username, password_hash, salt, updated_at)
  values (
    v_profile.id, v_email, v_profile.username,
    extensions.crypt(p_new_password, extensions.gen_salt('bf')), 'bcrypt', timezone('utc', now())
  )
  on conflict (user_id) do update set password_hash = excluded.password_hash, updated_at = excluded.updated_at;
end;
$$;

-- 8. Dedicated Admin login (team service)
create or replace function public.rpc_auth_admin_login(
  p_server_secret text,
  p_username text,
  p_password text,
  p_bridge_password text
)
returns public.profiles
language plpgsql
security definer
set search_path = public, private, auth, extensions
as $$
declare
  v_user text := lower(trim(p_username));
  v_profile public.profiles;
  v_creds private.auth_credentials;
begin
  perform private.assert_server_secret(p_server_secret);

  select * into v_profile from public.profiles
  where lower(username) = v_user and primary_role = 'admin' limit 1;

  if not found then
    raise exception 'UNAUTHORIZED: Invalid admin credentials.';
  end if;

  select * into v_creds from private.auth_credentials where user_id = v_profile.id;
  if not found or extensions.crypt(p_password, v_creds.password_hash) <> v_creds.password_hash then
    raise exception 'UNAUTHORIZED: Invalid admin credentials.';
  end if;

  update auth.users
  set encrypted_password = extensions.crypt(p_bridge_password, extensions.gen_salt('bf')),
      updated_at = timezone('utc', now())
  where id = v_profile.id;

  return v_profile;
end;
$$;

-- 9. Admin password reset confirm (strictly remijerphin@gmail.com)
create or replace function public.rpc_auth_admin_reset_confirm(
  p_server_secret text,
  p_otp_hash text,
  p_new_password text
)
returns void
language plpgsql
security definer
set search_path = public, private, extensions
as $$
declare
  v_chal private.otp_challenges;
  v_profile public.profiles;
begin
  perform private.assert_server_secret(p_server_secret);

  select * into v_chal from private.otp_challenges
  where lower(email) = 'remijerphin@gmail.com' and purpose = 'admin_password_reset'
  order by created_at desc limit 1;

  if not found or timezone('utc', now()) > v_chal.expires_at or v_chal.attempts >= 5 then
    raise exception 'UNAUTHORIZED: Admin reset OTP missing or expired.';
  end if;
  if v_chal.otp_hash <> p_otp_hash then
    update private.otp_challenges set attempts = attempts + 1 where id = v_chal.id;
    raise exception 'UNAUTHORIZED: Invalid admin reset OTP.';
  end if;

  select * into v_profile from public.profiles where primary_role = 'admin' and lower(email) = 'remijerphin@gmail.com' limit 1;
  if not found then
    raise exception 'NOT_FOUND: Admin account not found.';
  end if;

  delete from private.otp_challenges where id = v_chal.id;

  update private.auth_credentials
  set password_hash = extensions.crypt(p_new_password, extensions.gen_salt('bf')),
      updated_at = timezone('utc', now())
  where user_id = v_profile.id;
end;
$$;

revoke all on function public.rpc_auth_upsert_otp(text, text, text, text, timestamptz) from public;
revoke all on function public.rpc_auth_verify_otp(text, text, text, text) from public;
revoke all on function public.rpc_auth_complete_onboarding(text, uuid, text, text, date, text, text, public.role_key, public.supported_locale) from public;
revoke all on function public.rpc_auth_verify_password(text, text, text, text) from public;
revoke all on function public.rpc_auth_reset_user_password(text, text, text, text) from public;
revoke all on function public.rpc_auth_admin_login(text, text, text, text) from public;
revoke all on function public.rpc_auth_admin_reset_confirm(text, text, text) from public;

grant execute on function public.rpc_auth_upsert_otp(text, text, text, text, timestamptz) to anon, authenticated, service_role;
grant execute on function public.rpc_auth_verify_otp(text, text, text, text) to anon, authenticated, service_role;
grant execute on function public.rpc_auth_complete_onboarding(text, uuid, text, text, date, text, text, public.role_key, public.supported_locale) to anon, authenticated, service_role;
grant execute on function public.rpc_auth_verify_password(text, text, text, text) to anon, authenticated, service_role;
grant execute on function public.rpc_auth_reset_user_password(text, text, text, text) to anon, authenticated, service_role;
grant execute on function public.rpc_auth_admin_login(text, text, text, text) to anon, authenticated, service_role;
grant execute on function public.rpc_auth_admin_reset_confirm(text, text, text) to anon, authenticated, service_role;
