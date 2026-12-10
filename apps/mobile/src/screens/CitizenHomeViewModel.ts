import { DESIGN_TOKENS } from '../../../../shared/constants/design-tokens.ts';
import { getLocaleDictionary } from '../../../../modules/multilingual-support/translator.ts';
import { AI_CAMERA_CAPABILITY } from '../../../../ai/ai-camera/camera-architecture.ts';
import { buildHotspotMarkerViewModel } from '../../../../shared/components/report-view-model.ts';
import type { CleanlinessScore, Report, SupportedLocale } from '../../../../shared/types/domain.ts';

export interface CitizenDashboardProps {
  locale: SupportedLocale;
  mapsConfigured: boolean;
  reports: Report[];
  cleanliness: CleanlinessScore | null;
}

/**
 * Citizen & Volunteer Home View Blueprint (React Native / Expo compatible).
 * Surfaces live hotspot markers, cleanliness score transparency, and explicit configuration notices.
 */
export function buildCitizenHomeViewModel(props: CitizenDashboardProps) {
  const dict = getLocaleDictionary(props.locale);
  const markers = props.reports.map(buildHotspotMarkerViewModel);

  return {
    theme: DESIGN_TOKENS,
    title: dict.app.name,
    tagline: dict.app.tagline,
    navigation: dict.nav,
    mapSection: {
      provider: 'google_maps',
      configured: props.mapsConfigured,
      configurationNotice: props.mapsConfigured
        ? null
        : 'Google Maps API key not configured (set EXPO_PUBLIC_GOOGLE_MAPS_API_KEY). Showing coordinate list fallback.',
      markers,
    },
    aiCameraBanner: {
      label: dict.aiCamera.comingSoon,
      operational: AI_CAMERA_CAPABILITY.operational,
      plannedCapabilities: AI_CAMERA_CAPABILITY.plannedCapabilities,
    },
    cleanlinessSummary: props.cleanliness,
  };
}
