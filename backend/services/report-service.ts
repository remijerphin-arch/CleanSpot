import { randomUUID } from 'node:crypto';
import {
  canRoleTransitionReport,
  type ReportStatus,
  type RoleKey,
} from '../../shared/constants/report-lifecycle.ts';
import {
  WASTE_CATEGORY_METADATA,
  isHazardousCategory,
} from '../../shared/constants/waste-categories.ts';
import { DEFAULT_REWARD_RULES } from '../../shared/constants/reward-rules.ts';
import { validateCreateReportInput } from '../../shared/validators/schemas.ts';
import { haversineDistanceMeters } from '../../shared/utilities/geo.ts';
import { verifyUploadedImageMetadata } from '../../ai/image-verification/image-verifier.ts';
import { detectDuplicateReport } from '../../ai/duplicate-detection/duplicate-detector.ts';
import { WasteClassificationService } from '../../ai/waste-classification/waste-classifier.ts';
import type { SyntheticImageDetector } from '../../ai/ai-generated-image-detection/synthetic-detector.ts';
import type { AiVisionProvider } from '../../integrations/ai-providers/provider-interface.ts';
import type { CleanSpotRepository } from '../database/repository.ts';
import type { AuthContext } from '../middleware/auth.ts';
import type {
  CleanupTask,
  Hotspot,
  Report,
  ReportAiResult,
  ReportImage,
} from '../../shared/types/domain.ts';
import type { NotificationService } from './notification-service.ts';

export class ReportService {
  private readonly repo: CleanSpotRepository;
  private readonly notifications: NotificationService;
  private readonly classifier: WasteClassificationService;
  private readonly syntheticDetector: SyntheticImageDetector;

  constructor(
    repo: CleanSpotRepository,
    notifications: NotificationService,
    visionProvider: AiVisionProvider,
    syntheticDetector: SyntheticImageDetector,
  ) {
    this.repo = repo;
    this.notifications = notifications;
    this.classifier = new WasteClassificationService(visionProvider);
    this.syntheticDetector = syntheticDetector;
  }

  async submitReport(auth: AuthContext, rawInput: unknown): Promise<{
    report: Report;
    cleanupTask: CleanupTask | null;
    duplicateDetected: boolean;
    safetyNotice: string;
  }> {
    if (auth.isSuspended) {
      throw new Error('FORBIDDEN: Account is suspended.');
    }

    const validation = validateCreateReportInput(rawInput);
    if (!validation.success) {
      const msg = validation.issues.map((i) => `${i.field}: ${i.message}`).join('; ');
      throw new Error(`VALIDATION_ERROR: ${msg}`);
    }
    const input = validation.data;

    // Rate limit daily reports per citizen
    const oneDayAgo = new Date(Date.now() - 86_400_000).toISOString();
    const recentCount = await this.repo.countUserReportsSince(auth.userId, oneDayAgo);
    if (recentCount >= DEFAULT_REWARD_RULES.maxDailyReportsPerUser) {
      throw new Error('RATE_LIMITED: Daily report submission limit reached.');
    }

    const now = new Date().toISOString();
    const reportId = randomUUID();
    const catMeta = WASTE_CATEGORY_METADATA[input.wasteCategory];
    const hazardous = isHazardousCategory(input.wasteCategory);

    // 1. Metadata & image reuse checks
    const knownHashes = await this.repo.getKnownReportImageHashes();
    const firstImg = input.images[0]!;
    const imageCheck = verifyUploadedImageMetadata({
      mimeType: firstImg.mimeType,
      fileSizeBytes: firstImg.fileSizeBytes,
      widthPx: firstImg.widthPx ?? null,
      heightPx: firstImg.heightPx ?? null,
      sha256Hash: firstImg.sha256Hash,
      exifLatitude: firstImg.exifLatitude,
      exifLongitude: firstImg.exifLongitude,
      reportLatitude: input.latitude,
      reportLongitude: input.longitude,
      knownHashes,
    });

    // 2. Duplicate detection (hash + geo + time)
    const existingReports = await this.repo.listReports();
    const dupCheck = detectDuplicateReport(
      {
        latitude: input.latitude,
        longitude: input.longitude,
        sha256Hashes: input.images.map((i) => i.sha256Hash),
        perceptualHashes: input.images.map((i) => i.perceptualHash).filter((x): x is string => Boolean(x)),
        createdAtIso: now,
      },
      existingReports.map((r) => ({
        ...r,
        imageHashes: r.images?.map((im) => im.sha256Hash) ?? [],
        perceptualHashes: r.images?.map((im) => im.perceptualHash).filter((x): x is string => Boolean(x)) ?? [],
      })),
    );

    // 3. Synthetic detection & waste classification (honest fallback if provider unconfigured)
    const syntheticResult = await this.syntheticDetector.detect({
      storagePath: firstImg.storagePath,
      sha256Hash: firstImg.sha256Hash,
      mimeType: firstImg.mimeType,
    });

    const classification = await this.classifier.classifyReportImage({
      imageBase64OrUrl: firstImg.storagePath,
      mimeType: firstImg.mimeType,
      userSelectedCategory: input.wasteCategory,
    });

    // Determine initial lifecycle state after NEW -> AI_REVIEW
    let nextStatus: ReportStatus = 'AI_REVIEW';
    let requiresHumanReview = true;
    let duplicateOfReportId: string | null = null;

    if (dupCheck.isDuplicate && dupCheck.matchedReportId) {
      nextStatus = 'DUPLICATE';
      duplicateOfReportId = dupCheck.matchedReportId;
      requiresHumanReview = false;
    } else if (imageCheck.reviewRecommendation === 'reject_candidate') {
      nextStatus = 'AI_REVIEW';
      requiresHumanReview = true;
    } else if (
      classification.isConfigured &&
      classification.reviewRecommendation === 'auto_pass' &&
      syntheticResult.reviewStatus === 'passed'
    ) {
      nextStatus = hazardous ? 'VERIFIED' : 'OPEN_FOR_CLEANUP';
      requiresHumanReview = false;
    }

    // Associate or create hotspot within 75m
    const hotspots = await this.repo.listHotspots();
    let hotspot: Hotspot | undefined = hotspots.find(
      (h) => haversineDistanceMeters(input.latitude, input.longitude, h.centerLatitude, h.centerLongitude) <= 75,
    );
    if (!hotspot) {
      hotspot = await this.repo.saveHotspot({
        id: randomUUID(),
        neighbourhoodId: input.neighbourhoodId ?? null,
        centerLatitude: input.latitude,
        centerLongitude: input.longitude,
        radiusMeters: 75,
        reportCount: 1,
        reopenedCount: 0,
        currentSeverity: input.severity,
        isRecurring: false,
        lastReportedAt: now,
      });
    } else {
      hotspot.reportCount += 1;
      hotspot.isRecurring = hotspot.reportCount >= 3 || hotspot.reopenedCount >= 1;
      hotspot.lastReportedAt = now;
      hotspot = await this.repo.saveHotspot(hotspot);
    }

    const report: Report = {
      id: reportId,
      reporterId: auth.userId,
      neighbourhoodId: input.neighbourhoodId ?? null,
      hotspotId: hotspot.id,
      assignedAuthorityId: null,
      assignedNgoId: null,
      assignedTeamId: null,
      latitude: input.latitude,
      longitude: input.longitude,
      address: input.address,
      wasteCategory: input.wasteCategory,
      hazardLevel: catMeta.hazardLevel,
      severity: input.severity,
      description: input.description,
      status: nextStatus,
      duplicateOfReportId,
      requiresHumanReview,
      escalatedToAuthority: catMeta.requiresAuthorityEscalation,
      verifiedAt: nextStatus === 'VERIFIED' || nextStatus === 'OPEN_FOR_CLEANUP' ? now : null,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    const images: ReportImage[] = input.images.map((im) => ({
      id: randomUUID(),
      reportId,
      uploaderId: auth.userId,
      storagePath: im.storagePath,
      mimeType: im.mimeType,
      fileSizeBytes: im.fileSizeBytes,
      widthPx: im.widthPx ?? null,
      heightPx: im.heightPx ?? null,
      sha256Hash: im.sha256Hash.toLowerCase(),
      perceptualHash: im.perceptualHash ?? null,
      exifLatitude: im.exifLatitude ?? null,
      exifLongitude: im.exifLongitude ?? null,
      capturedAt: im.capturedAt ?? null,
      createdAt: now,
    }));

    const aiResult: ReportAiResult = {
      id: randomUUID(),
      reportId,
      providerName: classification.providerName,
      isConfigured: classification.isConfigured,
      imageValidityPassed: imageCheck.imageValidityPassed,
      manipulationRisk: imageCheck.manipulationRisk,
      syntheticClassification: syntheticResult.classification,
      syntheticConfidence: syntheticResult.confidence,
      wasteDetected: classification.wasteDetected,
      predictedCategory: classification.predictedCategory,
      classificationConfidence: classification.confidence,
      duplicateScore: dupCheck.duplicateScore,
      duplicateCandidateReportId: dupCheck.matchedReportId,
      reviewRecommendation: imageCheck.reviewRecommendation,
      rawMetadata: {
        suspiciousSignals: imageCheck.suspiciousSignals,
        duplicateReasons: dupCheck.reasons,
        reliabilityDisclaimer: imageCheck.reliabilityDisclaimer,
      },
      createdAt: now,
    };

    const savedReport = await this.repo.createReport(report, images, aiResult);
    await this.repo.addReportStatusHistory({
      reportId,
      fromStatus: 'NEW',
      toStatus: nextStatus,
      changedBy: auth.userId,
      reason: dupCheck.isDuplicate
        ? `Auto-marked duplicate of ${dupCheck.matchedReportId}`
        : 'Initial intake and AI/metadata evaluation',
    });

    // Create cleanup task ONLY when open for cleanup and safe for volunteers (never hazardous authority-only)
    let cleanupTask: CleanupTask | null = null;
    if (nextStatus === 'OPEN_FOR_CLEANUP' && catMeta.volunteerEligible) {
      cleanupTask = await this.repo.createCleanupTask({
        id: randomUUID(),
        reportId,
        title: `Cleanup: ${catMeta.label}`,
        instructions: catMeta.segregationHint,
        safetyWarning: catMeta.safetyWarning,
        isExclusive: true,
        maxVolunteers: 1,
        claimedByUserId: null,
        claimedByTeamId: null,
        claimedByNgoId: null,
        claimedAt: null,
        deadlineAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
        status: 'open',
        pointsReward: DEFAULT_REWARD_RULES.verifiedCleanupBasePoints[input.severity],
        createdAt: now,
        updatedAt: now,
      });
    }

    await this.repo.appendAuditLog({
      id: randomUUID(),
      actorId: auth.userId,
      actorRole: auth.role,
      action: 'REPORT_CREATED',
      entityType: 'report',
      entityId: reportId,
      metadata: { status: nextStatus, hazardous, duplicateDetected: dupCheck.isDuplicate },
      createdAt: now,
    });

    if (hazardous) {
      await this.notifications.notifyUser({
        userId: auth.userId,
        notificationType: 'safety_alert',
        title: 'Hazardous waste escalated to authorities',
        body: catMeta.safetyWarning,
        referenceType: 'report',
        referenceId: reportId,
      });
    }

    return {
      report: savedReport,
      cleanupTask,
      duplicateDetected: dupCheck.isDuplicate,
      safetyNotice: catMeta.safetyWarning,
    };
  }

  async transitionReportStatus(
    auth: AuthContext,
    reportId: string,
    toStatus: ReportStatus,
    reason: string,
  ): Promise<{ report: Report; cleanupTask: CleanupTask | null }> {
    const report = await this.repo.getReportById(reportId);
    if (!report) {
      throw new Error('NOT_FOUND: Report not found.');
    }

    const task = await this.repo.getCleanupTaskByReportId(reportId);
    const isReporter = report.reporterId === auth.userId;
    const isClaimant = task?.claimedByUserId === auth.userId;

    if (!canRoleTransitionReport(auth.role, report.status, toStatus, isReporter, isClaimant)) {
      throw new Error(
        `INVALID_STATE_TRANSITION: Role '${auth.role}' cannot transition report from '${report.status}' to '${toStatus}'.`,
      );
    }

    const fromStatus = report.status;
    const now = new Date().toISOString();
    report.status = toStatus;
    if (toStatus === 'VERIFIED' && !report.verifiedAt) report.verifiedAt = now;
    if (toStatus === 'COMPLETED' && !report.completedAt) report.completedAt = now;
    if (toStatus === 'OPEN_FOR_CLEANUP' || toStatus === 'VERIFIED') {
      report.requiresHumanReview = false;
    }

    const updated = await this.repo.updateReport(report);
    await this.repo.addReportStatusHistory({
      reportId,
      fromStatus,
      toStatus,
      changedBy: auth.userId,
      reason,
    });

    let cleanupTask = task;
    const catMeta = WASTE_CATEGORY_METADATA[updated.wasteCategory];
    if (toStatus === 'OPEN_FOR_CLEANUP' && !cleanupTask && catMeta.volunteerEligible) {
      cleanupTask = await this.repo.createCleanupTask({
        id: randomUUID(),
        reportId,
        title: `Cleanup: ${catMeta.label}`,
        instructions: catMeta.segregationHint,
        safetyWarning: catMeta.safetyWarning,
        isExclusive: true,
        maxVolunteers: 1,
        claimedByUserId: null,
        claimedByTeamId: null,
        claimedByNgoId: null,
        claimedAt: null,
        deadlineAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
        status: 'open',
        pointsReward: DEFAULT_REWARD_RULES.verifiedCleanupBasePoints[updated.severity],
        createdAt: now,
        updatedAt: now,
      });
    }

    await this.repo.appendAuditLog({
      id: randomUUID(),
      actorId: auth.userId,
      actorRole: auth.role,
      action: 'REPORT_STATUS_TRANSITION',
      entityType: 'report',
      entityId: reportId,
      metadata: { fromStatus, toStatus, reason },
      createdAt: now,
    });

    return { report: updated, cleanupTask };
  }
}
