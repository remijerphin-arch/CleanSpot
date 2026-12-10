-- CleanSpot Development / Reference Seed Data
-- Safe, idempotent reference data for roles, permissions, badges, and sample neighbourhoods.

insert into public.roles (key, name, description) values
  ('citizen', 'Citizen', 'Reports garbage hotspots and tracks neighbourhood cleanliness'),
  ('volunteer', 'Volunteer', 'Claims cleanup tasks, submits before/after evidence, earns verified rewards'),
  ('ngo_coordinator', 'NGO Coordinator', 'Organizes teams, campaigns, and community cleanup events'),
  ('authority_officer', 'Authority Officer', 'Manages municipal jurisdiction reports, hazardous escalations, and SLAs'),
  ('sponsor_manager', 'Sponsor Manager', 'Funds approved CSR campaigns and approved reward catalog items'),
  ('moderator', 'Moderator', 'Reviews flagged content, disputes, and AI-flagged reports'),
  ('admin', 'Administrator', 'Full platform oversight, organization approvals, and audit review')
on conflict (key) do nothing;

insert into public.permissions (code, description) values
  ('report:create', 'Submit a new waste report'),
  ('report:transition_official', 'Update official municipal status or escalate hazardous waste'),
  ('report:moderate', 'Approve, reject, or mark duplicate reports'),
  ('cleanup:claim', 'Claim open cleanup tasks'),
  ('cleanup:verify', 'Verify submitted before/after cleanup evidence'),
  ('reward:manage_catalog', 'Approve or update reward catalog items'),
  ('reward:credit_verified', 'Trigger verified cleanup reward credits'),
  ('org:approve', 'Approve NGO, authority, or sponsor accounts'),
  ('audit:read', 'Read system audit logs')
on conflict (code) do nothing;

insert into public.badges (code, name, description, icon_name, rule_type, rule_threshold) values
  ('first_cleanup', 'First Cleanup', 'Completed and verified your first CleanSpot cleanup task', 'sprout', 'verified_cleanups', 1),
  ('plastic_warrior', 'Plastic Warrior', 'Verified 5 plastic waste cleanups', 'recycle', 'plastic_cleanups', 5),
  ('community_champion', 'Community Champion', 'Completed 10 verified cleanups in your community', 'award', 'verified_cleanups', 10),
  ('streak_7', '7-Day Green Streak', 'Maintained 7 consecutive days of verified environmental activity', 'flame', 'streak_days', 7),
  ('neighbourhood_guardian', 'Neighbourhood Guardian', 'Verified 25 cleanups across local hotspots', 'shield-check', 'verified_cleanups', 25),
  ('adopt_street_champion', 'Adopt-a-Street Champion', 'Completed 5 scheduled Adopt-a-Street inspections', 'map-pin', 'adopted_inspections', 5)
on conflict (code) do nothing;
