-- CleanSpot Migration 0008: Row Level Security (RLS) Policies
-- Critical principle: users cannot directly mutate points, report verification states, or approval flags.

do $$
declare
  tbl text;
begin
  for tbl in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security;', tbl);
  end loop;
end $$;

-- Roles & permissions: readable by authenticated users, writable only by service role / admins
create policy "roles_read_all" on public.roles for select to authenticated using (true);
create policy "permissions_read_admin" on public.permissions for select to authenticated using (public.current_user_has_role('admin'));
create policy "role_permissions_read_admin" on public.role_permissions for select to authenticated using (public.current_user_has_role('admin'));

-- Profiles: users read public display info or own profile; update only safe own fields (not points_balance/primary_role/is_suspended)
create policy "profiles_select_authenticated" on public.profiles
  for select to authenticated using (true);
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check (id = auth.uid() and primary_role = 'citizen' and points_balance = 0);
create policy "profiles_update_own_safe" on public.profiles
  for update to authenticated
  using (id = auth.uid() and not is_suspended)
  with check (
    id = auth.uid()
    and primary_role = (select p.primary_role from public.profiles p where p.id = auth.uid())
    and points_balance = (select p.points_balance from public.profiles p where p.id = auth.uid())
    and is_suspended = (select p.is_suspended from public.profiles p where p.id = auth.uid())
  );

-- User verifications: own read/create, admin/moderator review
create policy "user_verifications_select_own_or_admin" on public.user_verifications
  for select to authenticated using (user_id = auth.uid() or public.current_user_has_role('admin') or public.current_user_has_role('moderator'));
create policy "user_verifications_insert_own" on public.user_verifications
  for insert to authenticated with check (user_id = auth.uid() and status = 'pending');

-- Public geographic & community reference tables
create policy "neighbourhoods_read_all" on public.neighbourhoods for select using (true);
create policy "hotspots_read_all" on public.hotspots for select using (true);
create policy "recycling_partners_read_verified" on public.recycling_partners for select using (is_verified or public.current_user_has_role('admin'));
create policy "badges_read_all" on public.badges for select using (true);
create policy "cleanliness_scores_read_all" on public.cleanliness_scores for select using (true);

-- Reports: public verified/open/completed readable; reporters see own NEW/AI_REVIEW/REJECTED; admins/authorities/NGOs see operational reports
create policy "reports_select_scoped" on public.reports
  for select using (
    status in ('VERIFIED', 'OPEN_FOR_CLEANUP', 'CLAIMED', 'CLEANING', 'CLEANUP_SUBMITTED', 'VERIFICATION_PENDING', 'COMPLETED', 'REOPENED')
    or reporter_id = auth.uid()
    or public.current_user_has_role('admin')
    or public.current_user_has_role('moderator')
    or public.current_user_has_role('authority_officer')
    or public.current_user_has_role('ngo_coordinator')
  );

create policy "reports_insert_citizen" on public.reports
  for insert to authenticated
  with check (
    reporter_id = auth.uid()
    and status = 'NEW'
  );

-- Report images & AI results
create policy "report_images_select" on public.report_images
  for select using (
    exists (select 1 from public.reports r where r.id = report_id)
  );
create policy "report_images_insert_reporter" on public.report_images
  for insert to authenticated
  with check (
    uploader_id = auth.uid()
    and exists (select 1 from public.reports r where r.id = report_id and r.reporter_id = auth.uid())
  );

create policy "report_ai_results_read_scoped" on public.report_ai_results
  for select to authenticated
  using (
    public.current_user_has_role('admin')
    or public.current_user_has_role('moderator')
    or public.current_user_has_role('authority_officer')
    or exists (select 1 from public.reports r where r.id = report_id and r.reporter_id = auth.uid())
  );

create policy "report_status_history_read" on public.report_status_history
  for select to authenticated using (true);

-- Cleanup tasks, assignments, evidence, verifications
create policy "cleanup_tasks_read_all" on public.cleanup_tasks for select using (true);
create policy "cleanup_assignments_read" on public.cleanup_assignments for select to authenticated using (true);

create policy "cleanup_evidence_read" on public.cleanup_evidence for select to authenticated using (true);
create policy "cleanup_evidence_insert_assigned" on public.cleanup_evidence
  for insert to authenticated
  with check (
    submitted_by = auth.uid()
    and exists (
      select 1 from public.cleanup_tasks ct
      where ct.id = task_id
        and (
          ct.claimed_by_user_id = auth.uid()
          or exists (
            select 1 from public.cleanup_assignments ca
            where ca.task_id = ct.id and ca.volunteer_id = auth.uid() and ca.status in ('accepted', 'active')
          )
        )
    )
  );

create policy "cleanup_verifications_read" on public.cleanup_verifications
  for select to authenticated using (true);

-- Events, teams, adopted locations, organizations
create policy "cleanup_events_read" on public.cleanup_events for select using (true);
create policy "event_participants_read" on public.event_participants for select to authenticated using (true);
create policy "event_participants_insert_own" on public.event_participants
  for insert to authenticated with check (user_id = auth.uid());

create policy "teams_read_public_or_member" on public.teams
  for select using (is_public or captain_user_id = auth.uid() or exists (select 1 from public.team_members tm where tm.team_id = id and tm.user_id = auth.uid()));
create policy "team_members_read" on public.team_members for select to authenticated using (true);

create policy "adopted_locations_read" on public.adopted_locations for select using (true);

create policy "ngos_read" on public.ngos for select using (approval_status = 'verified' or owner_user_id = auth.uid() or public.current_user_has_role('admin'));
create policy "authorities_read" on public.authorities for select to authenticated using (approval_status = 'verified' or admin_user_id = auth.uid() or public.current_user_has_role('admin'));
create policy "sponsors_read" on public.sponsors for select using (approval_status = 'verified' or owner_user_id = auth.uid() or public.current_user_has_role('admin'));

-- Sponsors CANNOT manipulate cleanup_verifications, points_ledger, or reward_transactions (no insert/update/delete policies granted to sponsors or citizens!)
create policy "sponsorship_campaigns_read" on public.sponsorship_campaigns
  for select using (status in ('active', 'completed') or public.current_user_has_role('admin') or exists (select 1 from public.sponsors s where s.id = sponsor_id and s.owner_user_id = auth.uid()));

create policy "rewards_read_active" on public.rewards
  for select using (is_active or public.current_user_has_role('admin'));

-- Points ledger & reward transactions: strictly own read + admin read; NEVER client writable
create policy "points_ledger_read_own_or_admin" on public.points_ledger
  for select to authenticated
  using (user_id = auth.uid() or public.current_user_has_role('admin'));

create policy "reward_transactions_read_own_or_admin" on public.reward_transactions
  for select to authenticated
  using (user_id = auth.uid() or public.current_user_has_role('admin'));

create policy "user_badges_read_all" on public.user_badges for select using (true);
create policy "challenges_read_all" on public.challenges for select using (true);
create policy "challenge_participants_read" on public.challenge_participants for select to authenticated using (true);
create policy "streaks_read_own" on public.streaks for select to authenticated using (user_id = auth.uid() or public.current_user_has_role('admin'));

-- Notifications & messaging
create policy "notifications_read_own" on public.notifications
  for select to authenticated using (user_id = auth.uid());
create policy "notifications_update_read_own" on public.notifications
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "conversations_read_participant" on public.conversations
  for select to authenticated
  using (exists (select 1 from public.conversation_participants cp where cp.conversation_id = id and cp.user_id = auth.uid()));

create policy "conversation_participants_read" on public.conversation_participants
  for select to authenticated
  using (exists (select 1 from public.conversation_participants cp where cp.conversation_id = conversation_id and cp.user_id = auth.uid()));

create policy "messages_read_participant" on public.messages
  for select to authenticated
  using (exists (select 1 from public.conversation_participants cp where cp.conversation_id = conversation_id and cp.user_id = auth.uid()));

create policy "messages_insert_participant" on public.messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and exists (select 1 from public.conversation_participants cp where cp.conversation_id = conversation_id and cp.user_id = auth.uid())
  );

-- Social feed
create policy "social_posts_read_visible" on public.social_posts
  for select using (not is_hidden or author_id = auth.uid() or public.current_user_has_role('moderator') or public.current_user_has_role('admin'));
create policy "social_posts_insert_own" on public.social_posts
  for insert to authenticated with check (author_id = auth.uid() and not is_hidden);

create policy "comments_read_visible" on public.comments
  for select using (not is_hidden or author_id = auth.uid() or public.current_user_has_role('moderator') or public.current_user_has_role('admin'));
create policy "comments_insert_own" on public.comments
  for insert to authenticated with check (author_id = auth.uid() and not is_hidden);

create policy "reactions_read_all" on public.reactions for select using (true);
create policy "reactions_manage_own" on public.reactions
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Feedback, moderation, impact reports, audit logs
create policy "feedback_insert_own" on public.feedback for insert to authenticated with check (user_id = auth.uid());
create policy "feedback_read_own_or_admin" on public.feedback for select to authenticated using (user_id = auth.uid() or public.current_user_has_role('admin') or public.current_user_has_role('moderator'));

create policy "moderation_actions_read_admin" on public.moderation_actions
  for select to authenticated using (public.current_user_has_role('admin') or public.current_user_has_role('moderator'));

create policy "impact_reports_read_scoped" on public.impact_reports
  for select to authenticated using (true);

create policy "audit_logs_read_admin" on public.audit_logs
  for select to authenticated using (public.current_user_has_role('admin'));
