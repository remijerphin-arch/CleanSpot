import { CleanSpotApiClient } from '../../../../shared/services/api-client.ts';
import type { Report } from '../../../../shared/types/domain.ts';

export class AuthorityPortalClient {
  private readonly api: CleanSpotApiClient;

  constructor(apiBaseUrl: string, token: string) {
    this.api = new CleanSpotApiClient(apiBaseUrl);
    this.api.setAccessToken(token);
  }

  async getUrgentAndHazardousQueue(): Promise<Report[]> {
    const res = await this.api.request<{ items: Report[] }>('/api/v1/reports');
    const items = res.data?.items ?? [];
    return items.filter(
      (r) => r.escalatedToAuthority || r.severity === 'critical' || r.severity === 'high',
    );
  }

  async updateOfficialStatus(
    reportId: string,
    toStatus: 'VERIFIED' | 'OPEN_FOR_CLEANUP' | 'REJECTED' | 'DISPUTED',
    reason: string,
  ) {
    return this.api.request(`/api/v1/reports/${encodeURIComponent(reportId)}/transition`, {
      method: 'POST',
      body: JSON.stringify({ toStatus, reason }),
    });
  }
}
