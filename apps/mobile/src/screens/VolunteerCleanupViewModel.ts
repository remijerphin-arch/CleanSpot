import { WASTE_CATEGORY_METADATA } from '../../../../shared/constants/waste-categories.ts';
import type { CleanupTask, Report } from '../../../../shared/types/domain.ts';

export interface MobileCleanupCard {
  taskId: string;
  title: string;
  address: string;
  categoryLabel: string;
  safetyWarning: string;
  pointsReward: number;
  status: CleanupTask['status'];
  canClaim: boolean;
  requiresBeforeAfterUpload: boolean;
}

export function buildVolunteerCleanupScreenModel(params: {
  tasks: CleanupTask[];
  reports: Report[];
  currentUserId: string | null;
}): {
  openTasks: MobileCleanupCard[];
  myActiveTasks: MobileCleanupCard[];
} {
  const reportById = new Map(params.reports.map((r) => [r.id, r]));

  const cards: MobileCleanupCard[] = params.tasks.map((task) => {
    const report = reportById.get(task.reportId);
    const meta = report ? WASTE_CATEGORY_METADATA[report.wasteCategory] : null;
    const isHazard = meta?.hazardLevel === 'hazardous_authority_only';

    return {
      taskId: task.id,
      title: task.title,
      address: report?.address ?? 'Geo-tagged hotspot',
      categoryLabel: meta?.label ?? 'Waste Cleanup',
      safetyWarning: task.safetyWarning,
      pointsReward: task.pointsReward,
      status: task.status,
      canClaim: task.status === 'open' && !isHazard,
      requiresBeforeAfterUpload:
        task.claimedByUserId === params.currentUserId &&
        (task.status === 'claimed' || task.status === 'in_progress'),
    };
  });

  return {
    openTasks: cards.filter((c) => c.canClaim),
    myActiveTasks: cards.filter((c) => c.requiresBeforeAfterUpload),
  };
}
