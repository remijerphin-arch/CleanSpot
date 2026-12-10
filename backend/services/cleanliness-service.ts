import { calculateCleanlinessScore } from '../../shared/utilities/cleanliness-score.ts';
import type { CleanSpotRepository } from '../database/repository.ts';
import type { CleanlinessScore } from '../../shared/types/domain.ts';

export class CleanlinessAnalyticsService {
  private readonly repo: CleanSpotRepository;

  constructor(repo: CleanSpotRepository) {
    this.repo = repo;
  }

  async computeScopeScore(params: {
    scopeType: CleanlinessScore['scopeType'];
    scopeId: string | null;
    scopeLabel: string;
  }): Promise<CleanlinessScore> {
    const reports = await this.repo.listReports();
    const hotspots = await this.repo.listHotspots();
    const recurringHotspotCount = hotspots.filter((h) => h.isRecurring).length;

    const tasks = await this.repo.listCleanupTasks();
    const activeVolunteers = new Set(
      tasks.map((t) => t.claimedByUserId).filter((id): id is string => Boolean(id)),
    ).size;

    return calculateCleanlinessScore({
      scopeType: params.scopeType,
      scopeId: params.scopeId,
      scopeLabel: params.scopeLabel,
      reports,
      recurringHotspotCount,
      activeVolunteerCount: activeVolunteers,
    });
  }
}
