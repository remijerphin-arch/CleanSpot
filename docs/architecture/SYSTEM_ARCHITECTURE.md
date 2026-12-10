# CleanSpot System Architecture

## Core Principle
**Reward verified environmental improvement, not raw complaint volume.**

## Layers

1. **Shared Domain & Validation (`shared/`)**
   - `constants/`: 11 waste categories with hazard levels & safety warnings, strict 14-state report lifecycle state machine (`ALLOWED_REPORT_TRANSITIONS`), role authorization matrix, reward rules, and design tokens.
   - `types/`: Domain entities matching PostgreSQL tables and unified `ApiResponse<T>` envelope.
   - `validators/`: Strict payload validation for GPS coordinates, image SHA-256 hashes, MIME types, sizes, and before/after cleanup evidence.
   - `utilities/`: Haversine geo math and explainable `calculateCleanlinessScore`.

2. **Database & Row Level Security (`backend/migrations/`)**
   - PostgreSQL migrations `0001` through `0009` targeting Supabase (`ojefbqmzbmopewpujlpk`).
   - Enforces RLS on all tables, append-only `points_ledger`, trigger-guarded report transitions, atomic `claim_cleanup_task` row locking, and idempotent `credit_points_atomic` RPC.

3. **Integrations (`integrations/`)**
   - `supabase/`: Public anon client vs strict server-only `SUPABASE_SERVICE_ROLE_KEY` guard.
   - `google-maps/`: Reverse geocoding and server-side hotspot clustering; returns explicit `CONFIGURATION_REQUIRED` when API keys are unset.
   - `ai-providers/`, `email-providers/`, `push-notifications/`: Pluggable adapter contracts.

4. **AI Services (`ai/`)**
   - Metadata/hash image verification (`image-verification`), duplicate detection (`duplicate-detection`), before/after verification (`cleanup-verification`), synthetic detection (`ai-generated-image-detection`), waste classification (`waste-classification`), hotspot recurrence prediction (`hotspot-prediction`), `COMING_SOON` camera contract (`ai-camera`), and multilingual voice intent contract (`voice-assistant`).

5. **Backend Services & HTTP API (`backend/`)**
   - Modular services (`report-service`, `cleanup-service`, `rewards-service`, `cleanliness-service`, `notification-service`) backed by `CleanSpotRepository` and runnable directly via `node backend/api/server.ts`.

6. **Applications (`apps/`)**
   - `apps/mobile/` (Citizen & Volunteer Expo/React Native)
   - `apps/admin-dashboard/` (Admin Portal)
   - `apps/ngo-portal/` (NGO Portal)
   - `apps/authority-portal/` (Municipal Authority Portal)
   - `apps/sponsor-portal/` (CSR Sponsor Portal — read-only impact analytics)

7. **Localization (`localization/` & `modules/multilingual-support/`)**
   - Dictionaries for `en`, `kn`, `hi`, `ta`, `te`, `ml`.
