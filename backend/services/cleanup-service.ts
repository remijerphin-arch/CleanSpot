import { randomUUID } from 'node:crypto';
import { isHazardousCategory } from '../../shared/constants/waste-categories.ts';
import { validateCleanupEvidenceInput } from '../../shared/validators/schemas.ts';
import { CleanupVerificationService } from '../../ai/cleanup-verification/cleanup-verifier.ts';
import type { AiVisionProvider } from '../../integrations/ai-providers/provider-interface.ts';
import type { CleanSpotRepository } from '../database/repository.ts';
import { hasAnyRole, type AuthContext } from '../middleware/auth.ts';
import type {
  CleanupEvidence,
  CleanupTask,
  CleanupVerification,
  Report,
} from '../../shared/types/domain.ts';
import type { NotificationService } from './notification-service.ts';
import type { RewardsService } from './rewards-service.ts';

export class CleanupService {
  private readonly repo: CleanSpotRepository;
  private readonly notifications: NotificationService;
  private readonly rewards: RewardsService;
  private readonly verifier: CleanupVerificationService;

  constructor(
    repo: CleanSpotRepository,
    notifications: NotificationService,
    rewards: RewardsService,
    visionProvider: AiVisionProvider,
  ) {
    this.repo = repo;
    this.notifications = notifications;
    this.rewards = rewards;
    this.verifier = new CleanupVerificationService(visionProvider);
  }

  async claimTask(auth: AuthContext, taskId: string): Promise<CleanupTask> {
    if (!hasAnyRole(auth, ['volunteer', 'ngo_coordinator', 'authority_officer', 'admin'])) {
      throw new Error('FORBIDDEN: Only volunteers, NGOs, or authorities can claim cleanup tasks.');
    }

    const task = await this.repo.getCleanupTaskById(taskId);
    if (!task) throw new Error('NOT_FOUND: Cleanup task not found.');

    const report = await this.repo.getReportById(task.reportId);
    if (!report) throw new Error('NOT_FOUND: Linked report not found.');

    if (
      isHazardousCategory(report.wasteCategory) &&
      !hasAnyRole(auth, ['authority_officer', 'admin'])
    ) {
      throw new Error(
        'FORBIDDEN: Hazardous waste (medical/industrial) can only be handled by authorized municipal teams.',
      );
    }

    const claimed = await this.repo.claimCleanupTaskAtomic({
      taskId,
      userId: auth.userId,
    });
    // The atomic repository operation is the sole owner of the associated
    // report transition and history record. Repeating it here caused duplicate
    // audit rows against the database RPC.

    await this.notifications.notifyUser({
      userId: report.reporterId,
      notificationType: 'cleanup_task_accepted',
      title: 'Cleanup volunteer assigned',
      body: 'A volunteer has accepted the cleanup task for your reported location.',
      referenceType: 'cleanup_task',
      referenceId: taskId,
    });

    return claimed;
  }

  async startCleaning(auth: AuthContext, taskId: string): Promise<CleanupTask> {
    const task = await this.repo.getCleanupTaskById(taskId);
    if (!task) throw new Error('NOT_FOUND: Cleanup task not found.');
    if (task.claimedByUserId !== auth.userId && !hasAnyRole(auth, ['admin', 'authority_officer'])) {
      throw new Error('FORBIDDEN: Only the assigned cleaner can start this task.');
    }
    if (task.status !== 'claimed') {
      throw new Error(`INVALID_STATE_TRANSITION: Cannot start task from state '${task.status}'.`);
    }

    task.status = 'in_progress';
    const updatedTask = await this.repo.updateCleanupTask(task);

    const report = await this.repo.getReportById(task.reportId);
    if (report && report.status === 'CLAIMED') {
      report.status = 'CLEANING';
      await this.repo.updateReport(report);
      await this.repo.addReportStatusHistory({
        reportId: report.id,
        fromStatus: 'CLAIMED',
        toStatus: 'CLEANING',
        changedBy: auth.userId,
        reason: 'Volunteer started on-site cleanup',
      });
    }

    return updatedTask;
  }

  async submitEvidence(
    auth: AuthContext,
    taskId: string,
    rawInput: unknown,
  ): Promise<{
    task: CleanupTask;
    evidence: CleanupEvidence[];
    verification: CleanupVerification;
  }> {
    const task = await this.repo.getCleanupTaskById(taskId);
    if (!task) throw new Error('NOT_FOUND: Cleanup task not found.');
    if (task.claimedByUserId !== auth.userId && !hasAnyRole(auth, ['admin', 'authority_officer'])) {
      throw new Error('FORBIDDEN: Only the assigned cleaner can submit cleanup evidence.');
    }
    if (task.status !== 'claimed' && task.status !== 'in_progress') {
      throw new Error(`INVALID_STATE_TRANSITION: Cannot submit evidence while task is '${task.status}'.`);
    }

    const validation = validateCleanupEvidenceInput(rawInput);
    if (!validation.success) {
      const msg = validation.issues.map((i) => `${i.field}: ${i.message}`).join('; ');
      throw new Error(`VALIDATION_ERROR: ${msg}`);
    }

    const report = await this.repo.getReportById(task.reportId);
    if (!report) throw new Error('NOT_FOUND: Linked report not found.');

    const now = new Date().toISOString();
    const evidenceItems: CleanupEvidence[] = validation.data.evidence.map((ev) => ({
      id: randomUUID(),
      taskId,
      submittedBy: auth.userId,
      phase: ev.phase,
      mediaType: ev.mediaType,
      storagePath: ev.storagePath,
      mimeType: ev.mimeType,
      fileSizeBytes: ev.fileSizeBytes,
      sha256Hash: ev.sha256Hash.toLowerCase(),
      latitude: ev.latitude ?? null,
      longitude: ev.longitude ?? null,
      capturedAt: ev.capturedAt ?? null,
      notes: ev.notes ?? '',
      createdAt: now,
    }));

    const knownHashes = await this.repo.getKnownEvidenceHashes();
    const check = await this.verifier.verifyEvidence({
      report,
      evidence: evidenceItems,
      knownEvidenceHashes: knownHashes,
    });

    await this.repo.addCleanupEvidence(evidenceItems);

    if (report.status === 'CLAIMED') {
      report.status = 'CLEANING';
      await this.repo.updateReport(report);
    }
    report.status = 'CLEANUP_SUBMITTED';
    await this.repo.updateReport(report);
    report.status = 'VERIFICATION_PENDING';
    await this.repo.updateReport(report);

    task.status = check.decision === 'rejected' ? 'rejected' : 'under_review';
    const updatedTask = await this.repo.updateCleanupTask(task);

    const verification = await this.repo.saveCleanupVerification({
      id: randomUUID(),
      taskId,
      reportId: report.id,
      verifierId: null,
      aiSameLocation: check.aiSameLocation,
      aiWasteReduced: check.aiWasteReduced,
      aiConfidence: check.aiConfidence,
      evidenceReusedFlag: check.evidenceReusedFlag,
      decision: check.decision === 'approved' ? 'approved' : check.decision === 'rejected' ? 'rejected' : 'human_review_required',
      decisionNotes: check.reasons.join(' '),
      certificateCode: null,
      verifiedAt: null,
      createdAt: now,
    });

    if (check.decision === 'approved' && task.claimedByUserId) {
      return {
        task: (await this.approveOrRejectCleanup(auth, taskId, 'approved', 'AI-verified cleanup')).task,
        evidence: evidenceItems,
        verification,
      };
    }

    return {
      task: updatedTask,
      evidence: evidenceItems,
      verification,
    };
  }

  async approveOrRejectCleanup(
    auth: AuthContext,
    taskId: string,
    decision: 'approved' | 'rejected',
    notes: string,
  ): Promise<{ task: CleanupTask; report: Report; verification: CleanupVerification }> {
    if (!hasAnyRole(auth, ['admin', 'moderator', 'authority_officer'])) {
      throw new Error('FORBIDDEN: Only moderators, authorities, or admins can approve or reject cleanups.');
    }

    const task = await this.repo.getCleanupTaskById(taskId);
    if (!task) throw new Error('NOT_FOUND: Cleanup task not found.');
    const report = await this.repo.getReportById(task.reportId);
    if (!report) throw new Error('NOT_FOUND: Linked report not found.');

    if (report.status !== 'VERIFICATION_PENDING' && report.status !== 'CLEANUP_SUBMITTED' && report.status !== 'DISPUTED') {
      throw new Error(`INVALID_STATE_TRANSITION: Report is in '${report.status}', expected VERIFICATION_PENDING.`);
    }

    const now = new Date().toISOString();
    const certificateCode = decision === 'approved' ? `CS-CERT-${task.id.slice(0, 8).toUpperCase()}` : null;

    const verification = await this.repo.saveCleanupVerification({
      id: randomUUID(),
      taskId,
      reportId: report.id,
      verifierId: auth.userId,
      aiSameLocation: null,
      aiWasteReduced: decision === 'approved',
      aiConfidence: null,
      evidenceReusedFlag: false,
      decision,
      decisionNotes: notes,
      certificateCode,
      verifiedAt: now,
      createdAt: now,
    });

    if (decision === 'approved') {
      task.status = 'approved';
      await this.repo.updateCleanupTask(task);
      report.status = 'COMPLETED';
      report.completedAt = now;
      await this.repo.updateReport(report);
      await this.repo.addReportStatusHistory({
        reportId: report.id,
        fromStatus: 'VERIFICATION_PENDING',
        toStatus: 'COMPLETED',
        changedBy: auth.userId,
        reason: notes || 'Cleanup verified and approved',
      });

      if (task.claimedByUserId) {
        await this.rewards.creditVerifiedCleanupRewards({
          task,
          report,
          cleanerUserId: task.claimedByUserId,
          verifierUserId: auth.userId,
        });
      }
    } else {
      task.status = 'rejected';
      await this.repo.updateCleanupTask(task);
      report.status = 'REJECTED';
      await this.repo.updateReport(report);
      await this.repo.addReportStatusHistory({
        reportId: report.id,
        fromStatus: 'VERIFICATION_PENDING',
        toStatus: 'REJECTED',
        changedBy: auth.userId,
        reason: notes || 'Cleanup verification rejected',
      });

      if (task.claimedByUserId) {
        await this.notifications.notifyUser({
          userId: task.claimedByUserId,
          notificationType: 'cleanup_rejected',
          title: 'Cleanup verification rejected',
          body: notes || 'Your submitted cleanup evidence did not pass verification.',
          referenceType: 'cleanup_task',
          referenceId: taskId,
        });
      }
    }

    return { task, report, verification };
  }
}
