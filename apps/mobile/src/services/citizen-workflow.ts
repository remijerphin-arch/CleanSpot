import { CleanSpotApiClient } from '../../../../shared/services/api-client.ts';
import type { WasteCategory } from '../../../../shared/constants/waste-categories.ts';
import type { CleanupTask, CleanlinessScore, Report, ReportSeverity } from '../../../../shared/types/domain.ts';

export class CitizenWorkflowService {
  private readonly api: CleanSpotApiClient;

  constructor(apiBaseUrl: string, accessToken?: string) {
    this.api = new CleanSpotApiClient(apiBaseUrl);
    if (accessToken) this.api.setAccessToken(accessToken);
  }

  async loadNearbyHotspots(): Promise<{ items: Report[] }> {
    const res = await this.api.request<{ items: Report[] }>('/api/v1/reports');
    if (!res.ok || !res.data) {
      throw new Error(res.error?.message ?? 'Failed to load hotspot reports.');
    }
    return res.data;
  }

  async loadOpenCleanups(): Promise<{ items: CleanupTask[] }> {
    const res = await this.api.request<{ items: CleanupTask[] }>('/api/v1/cleanups');
    if (!res.ok || !res.data) {
      throw new Error(res.error?.message ?? 'Failed to load cleanup tasks.');
    }
    return res.data;
  }

  async loadCleanlinessScore(label = 'My Neighbourhood'): Promise<CleanlinessScore> {
    const res = await this.api.request<CleanlinessScore>(
      `/api/v1/analytics/cleanliness?label=${encodeURIComponent(label)}`,
    );
    if (!res.ok || !res.data) {
      throw new Error(res.error?.message ?? 'Failed to load cleanliness score.');
    }
    return res.data;
  }

  async submitGarbageReport(payload: {
    latitude: number;
    longitude: number;
    address: string;
    wasteCategory: WasteCategory;
    severity: ReportSeverity;
    description: string;
    imagePath: string;
    mimeType: string;
    fileSizeBytes: number;
    sha256Hash: string;
  }) {
    return this.api.request<{ report: Report; safetyNotice: string }>('/api/v1/reports', {
      method: 'POST',
      body: JSON.stringify({
        latitude: payload.latitude,
        longitude: payload.longitude,
        address: payload.address,
        wasteCategory: payload.wasteCategory,
        severity: payload.severity,
        description: payload.description,
        images: [
          {
            storagePath: payload.imagePath,
            mimeType: payload.mimeType,
            fileSizeBytes: payload.fileSizeBytes,
            sha256Hash: payload.sha256Hash,
          },
        ],
      }),
    });
  }
}
