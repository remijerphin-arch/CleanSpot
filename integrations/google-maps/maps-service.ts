import { haversineDistanceMeters } from '../../shared/utilities/geo.ts';
import type { Report } from '../../shared/types/domain.ts';

export interface ReverseGeocodeResult {
  formattedAddress: string;
  neighbourhood?: string;
  city?: string;
  postalCode?: string;
}

export interface MapCluster {
  clusterId: string;
  centerLatitude: number;
  centerLongitude: number;
  reportCount: number;
  maxSeverity: Report['severity'];
  reportIds: string[];
}

export class GoogleMapsIntegrationService {
  private readonly serverApiKey: string;

  constructor(apiKey: string = process.env.GOOGLE_MAPS_SERVER_API_KEY ?? '') {
    this.serverApiKey = apiKey.trim();
  }

  isConfigured(): boolean {
    return this.serverApiKey.length > 0;
  }

  getClientConfigurationStatus(): { configured: boolean; requiredEnvVars: string[] } {
    const hasPublic = Boolean(
      process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY,
    );
    return {
      configured: hasPublic || this.isConfigured(),
      requiredEnvVars: ['NEXT_PUBLIC_GOOGLE_MAPS_API_KEY', 'EXPO_PUBLIC_GOOGLE_MAPS_API_KEY', 'GOOGLE_MAPS_SERVER_API_KEY'],
    };
  }

  async reverseGeocode(latitude: number, longitude: number): Promise<ReverseGeocodeResult> {
    if (!this.isConfigured()) {
      throw new Error(
        'CONFIGURATION_REQUIRED: GOOGLE_MAPS_SERVER_API_KEY is not configured. Cannot perform live reverse geocoding.',
      );
    }

    const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.searchParams.set('latlng', `${latitude},${longitude}`);
    url.searchParams.set('key', this.serverApiKey);

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Google Maps Geocoding HTTP ${response.status}`);
    }
    const payload = (await response.json()) as {
      status: string;
      error_message?: string;
      results?: Array<{
        formatted_address: string;
        address_components: Array<{ long_name: string; types: string[] }>;
      }>;
    };

    if (payload.status !== 'OK' || !payload.results?.[0]) {
      throw new Error(`Google Maps Geocoding error: ${payload.status} ${payload.error_message ?? ''}`.trim());
    }

    const first = payload.results[0];
    const findComponent = (type: string) =>
      first.address_components.find((c) => c.types.includes(type))?.long_name;

    return {
      formattedAddress: first.formatted_address,
      neighbourhood: findComponent('sublocality') ?? findComponent('neighborhood'),
      city: findComponent('locality'),
      postalCode: findComponent('postal_code'),
    };
  }

  /**
   * Deterministic server-side marker clustering by radius in meters (works offline and online).
   */
  clusterReports(reports: Report[], clusterRadiusMeters = 120): MapCluster[] {
    const severityRank: Record<Report['severity'], number> = {
      low: 1,
      medium: 2,
      high: 3,
      critical: 4,
    };
    const clusters: MapCluster[] = [];

    for (const report of reports) {
      let matched: MapCluster | undefined;
      for (const c of clusters) {
        if (
          haversineDistanceMeters(report.latitude, report.longitude, c.centerLatitude, c.centerLongitude) <=
          clusterRadiusMeters
        ) {
          matched = c;
          break;
        }
      }
      if (!matched) {
        clusters.push({
          clusterId: `cluster_${clusters.length + 1}`,
          centerLatitude: report.latitude,
          centerLongitude: report.longitude,
          reportCount: 1,
          maxSeverity: report.severity,
          reportIds: [report.id],
        });
      } else {
        const n = matched.reportCount;
        matched.centerLatitude = (matched.centerLatitude * n + report.latitude) / (n + 1);
        matched.centerLongitude = (matched.centerLongitude * n + report.longitude) / (n + 1);
        matched.reportCount += 1;
        matched.reportIds.push(report.id);
        if (severityRank[report.severity] > severityRank[matched.maxSeverity]) {
          matched.maxSeverity = report.severity;
        }
      }
    }

    return clusters;
  }
}
