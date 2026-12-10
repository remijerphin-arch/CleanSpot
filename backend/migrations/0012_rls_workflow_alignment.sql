-- CleanSpot Migration 0012: Align Report Insert RLS & Auth User Sync

drop policy if exists "reports_insert_citizen" on public.reports;
create policy "reports_insert_citizen" on public.reports
  for insert to authenticated
  with check (
    reporter_id = auth.uid()
    and status in ('NEW', 'AI_REVIEW', 'DUPLICATE')
  );

drop policy if exists "profiles_select_authenticated" on public.profiles;
create policy "profiles_select_authenticated" on public.profiles
  for select to authenticated, anon using (true);

create policy "cleanup_verifications_update_elevated" on public.cleanup_verifications
  for update to authenticated
  using (
    public.current_user_has_role('moderator')
    or public.current_user_has_role('authority_officer')
    or public.current_user_has_role('admin')
  );
