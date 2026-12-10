import { CleanSpotApiClient } from '../../../../shared/services/api-client.ts';
import type { CleanupTask, CleanlinessScore, Report } from '../../../../shared/types/domain.ts';

export class AdminPortalClient {
  private readonly api: CleanSpotApiClient;

  constructor(apiBaseUrl: string, token: string) {
    this.api = new CleanSpotApiClient(apiBaseUrl);
    this.api.setAccessToken(token);
  }

  async getOverview() {
    const [reportsRes, cleanupsRes, scoreRes] = await Promise.all([
      this.api.request<{ items: Report[] }>('/api/v1/reports'),
      this.api.request<{ items: CleanupTask[] }>('/api/v1/cleanups'),
      this.api.request<CleanlinessScore>('/api/v1/analytics/cleanliness'),
    ]);

    const reports = reportsRes.data?.items ?? [];
    const tasks = cleanupsRes.data?.items ?? [];

    return {
      totalReports: reports.length,
      pendingReviewReports: reports.filter((r) => r.requiresHumanReview || r.status === 'AI_REVIEW').length,
      verificationPendingCleanups: reports.filter((r) => r.status === 'VERIFICATION_PENDING').length,
      completedCleanups: reports.filter((r) => r.status === 'COMPLETED').length,
      hazardousEscalations: reports.filter((r) => r.escalatedToAuthority).length,
      activeTasks: tasks.filter((t) => t.status === 'claimed' || t.status === 'in_progress').length,
      cleanlinessScore: scoreRes.data ?? null,
    };
  }

  async reviewCleanup(taskId: string, decision: 'approved' | 'rejected', notes: string) {
    return this.api.request(`/api/v1/cleanups/${encodeURIComponent(taskId)}/verify`, {
      method: 'POST',
      body: JSON.stringify({ decision, notes }),
    });
  }
}
