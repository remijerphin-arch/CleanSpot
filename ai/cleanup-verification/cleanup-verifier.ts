import type { AiVisionProvider } from '../../integrations/ai-providers/provider-interface.ts';
import { haversineDistanceMeters } from '../../shared/utilities/geo.ts';
import type { CleanupEvidence, Report } from '../../shared/types/domain.ts';

export interface CleanupVerificationCheckResult {
  decision: 'approved' | 'rejected' | 'human_review_required';
  aiSameLocation: boolean | null;
  aiWasteReduced: boolean | null;
  aiConfidence: number | null;
  evidenceReusedFlag: boolean;
  reasons: string[];
}

export class CleanupVerificationService {
  private readonly provider: AiVisionProvider;

  constructor(provider: AiVisionProvider) {
    this.provider = provider;
  }

  async verifyEvidence(params: {
    report: Report;
    evidence: CleanupEvidence[];
    knownEvidenceHashes: Set<string>;
  }): Promise<CleanupVerificationCheckResult> {
    const reasons: string[] = [];
    const beforeItems = params.evidence.filter((e) => e.phase === 'before');
    const afterItems = params.evidence.filter((e) => e.phase === 'after');

    if (beforeItems.length === 0 || afterItems.length === 0) {
      return {
        decision: 'rejected',
        aiSameLocation: null,
        aiWasteReduced: null,
        aiConfidence: null,
        evidenceReusedFlag: false,
        reasons: ['Both before-cleanup and after-cleanup evidence are mandatory.'],
      };
    }

    const beforeHashes = new Set(beforeItems.map((b) => b.sha256Hash.toLowerCase()));
    const afterHashes = afterItems.map((a) => a.sha256Hash.toLowerCase());

    const sameBeforeAfter = afterHashes.some((h) => beforeHashes.has(h));
    const reusedFromPrior = params.evidence.some((e) => params.knownEvidenceHashes.has(e.sha256Hash.toLowerCase()));

    if (sameBeforeAfter || reusedFromPrior) {
      return {
        decision: 'rejected',
        aiSameLocation: false,
        aiWasteReduced: false,
        aiConfidence: 0.99,
        evidenceReusedFlag: true,
        reasons: ['Evidence image hash reuse detected (identical before/after or previously submitted media).'],
      };
    }

    // Check GPS proximity when coordinates are attached to evidence
    for (const item of params.evidence) {
      if (item.latitude !== null && item.longitude !== null) {
        const dist = haversineDistanceMeters(
          params.report.latitude,
          params.report.longitude,
          item.latitude,
          item.longitude,
        );
        if (dist > 150) {
          reasons.push(`Evidence GPS is ${Math.round(dist)}m away from reported hotspot (>150m threshold).`);
          return {
            decision: 'human_review_required',
            aiSameLocation: false,
            aiWasteReduced: null,
            aiConfidence: 0.75,
            evidenceReusedFlag: false,
            reasons,
          };
        }
      }
    }

    if (!this.provider.isConfigured()) {
      reasons.push('AI vision verification provider is not configured; routed to human moderator/authority review.');
      return {
        decision: 'human_review_required',
        aiSameLocation: null,
        aiWasteReduced: null,
        aiConfidence: null,
        evidenceReusedFlag: false,
        reasons,
      };
    }

    const comparison = await this.provider.compareBeforeAfter({
      beforeImageUrlOrBase64: beforeItems[0]!.storagePath,
      afterImageUrlOrBase64: afterItems[0]!.storagePath,
    });

    if (comparison.sameLocation && comparison.wasteReduced && comparison.confidence >= 0.85) {
      return {
        decision: 'approved',
        aiSameLocation: true,
        aiWasteReduced: true,
        aiConfidence: comparison.confidence,
        evidenceReusedFlag: false,
        reasons: [comparison.notes],
      };
    }

    return {
      decision: 'human_review_required',
      aiSameLocation: comparison.sameLocation,
      aiWasteReduced: comparison.wasteReduced,
      aiConfidence: comparison.confidence,
      evidenceReusedFlag: false,
      reasons: [comparison.notes || 'Low confidence before/after comparison; escalated for human review.'],
    };
  }
}
