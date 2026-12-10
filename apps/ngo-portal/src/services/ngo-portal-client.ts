import { CleanSpotApiClient } from '../../../../shared/services/api-client.ts';
import type { CleanupTask, Report } from '../../../../shared/types/domain.ts';

export class NgoPortalClient {
  private readonly api: CleanSpotApiClient;

  constructor(apiBaseUrl: string, token: string) {
    this.api = new CleanSpotApiClient(apiBaseUrl);
    this.api.setAccessToken(token);
  }

  async listVolunteerEligibleOpportunities(): Promise<CleanupTask[]> {
    const [reportsRes, tasksRes] = await Promise.all([
      this.api.request<{ items: Report[] }>('/api/v1/reports'),
      this.api.request<{ items: CleanupTask[] }>('/api/v1/cleanups'),
    ]);
    const hazardousReportIds = new Set(
      (reportsRes.data?.items ?? [])
        .filter((r) => r.hazardLevel === 'hazardous_authority_only')
        .map((r) => r.id),
    );
    return (tasksRes.data?.items ?? []).filter(
      (t) => t.status === 'open' && !hazardousReportIds.has(t.reportId),
    );
  }

  async claimCleanupForNgo(taskId: string) {
    return this.api.request(`/api/v1/cleanups/${encodeURIComponent(taskId)}/claim`, {
      method: 'POST',
    });
  }
}
