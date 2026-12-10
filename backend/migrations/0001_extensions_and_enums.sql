-- CleanSpot Migration 0001: Extensions and Core Enum Types
-- Note: Do not apply directly to production until reviewed and approved.

create extension if not exists "pgcrypto";

do $$ begin
  create type public.role_key as enum (
    'citizen',
    'volunteer',
    'ngo_coordinator',
    'authority_officer',
    'sponsor_manager',
    'moderator',
    'admin'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.waste_category as enum (
    'household_garbage',
    'plastic_waste',
    'construction_waste',
    'electronic_waste',
    'organic_waste',
    'medical_waste',
    'industrial_waste',
    'mixed_waste',
    'overflowing_bins',
    'illegal_dumping',
    'other'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.report_severity as enum (
    'low',
    'medium',
    'high',
    'critical'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.report_status as enum (
    'NEW',
    'AI_REVIEW',
    'VERIFIED',
    'OPEN_FOR_CLEANUP',
    'CLAIMED',
    'CLEANING',
    'CLEANUP_SUBMITTED',
    'VERIFICATION_PENDING',
    'COMPLETED',
    'REJECTED',
    'DUPLICATE',
    'DISPUTED',
    'CANCELLED',
    'REOPENED'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.hazard_level as enum (
    'standard',
    'elevated',
    'hazardous_authority_only'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.cleanup_task_status as enum (
    'open',
    'claimed',
    'in_progress',
    'submitted',
    'under_review',
    'approved',
    'rejected',
    'disputed',
    'cancelled'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.evidence_phase as enum (
    'before',
    'during',
    'after'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.verification_decision as enum (
    'pending',
    'approved',
    'rejected',
    'human_review_required'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.reward_tx_type as enum (
    'verified_cleanup_credit',
    'verified_report_credit',
    'streak_bonus',
    'challenge_bonus',
    'redemption_debit',
    'fraud_reversal',
    'admin_adjustment'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.org_approval_status as enum (
    'pending',
    'verified',
    'suspended',
    'rejected'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.notification_channel as enum (
    'in_app',
    'email',
    'sms',
    'push'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.supported_locale as enum (
    'en',
    'kn',
    'hi',
    'ta',
    'te',
    'ml'
  );
exception when duplicate_object then null; end $$;
