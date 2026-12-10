import { CleanSpotApiClient } from '../../../../shared/services/api-client.ts';
import type { CleanlinessScore, Report } from '../../../../shared/types/domain.ts';

/**
 * Sponsor Portal Client:
 * Read-only access to verified environmental impact and cleanliness analytics.
 * Sponsors have no write path to cleanup verifications, report states, or user rewards.
 */
export class SponsorPortalClient {
  private readonly api: CleanSpotApiClient;

  constructor(apiBaseUrl: string, token: string) {
    this.api = new CleanSpotApiClient(apiBaseUrl);
    this.api.setAccessToken(token);
  }

  async getVerifiedImpactSummary(label = 'CSR Sponsored Impact') {
    const [reportsRes, scoreRes] = await Promise.all([
      this.api.request<{ items: Report[] }>('/api/v1/reports'),
      this.api.request<CleanlinessScore>(`/api/v1/analytics/cleanliness?label=${encodeURIComponent(label)}`),
    ]);
    const verifiedCleanups = (reportsRes.data?.items ?? []).filter((r) => r.status === 'COMPLETED');
    return {
      verifiedCleanupsCount: verifiedCleanups.length,
      cleanlinessScore: scoreRes.data ?? null,
    };
  }
}
