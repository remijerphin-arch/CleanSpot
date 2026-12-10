import { haversineDistanceMeters } from '../../shared/utilities/geo.ts';
import type { Report } from '../../shared/types/domain.ts';

export interface DuplicateCandidateInput {
  latitude: number;
  longitude: number;
  sha256Hashes: string[];
  perceptualHashes?: string[];
  createdAtIso: string;
}

export interface DuplicateDetectionResult {
  isDuplicate: boolean;
  duplicateScore: number;
  matchedReportId: string | null;
  reasons: string[];
}

export function hammingDistanceHex(a: string, b: string): number | null {
  if (!a || !b || a.length !== b.length) return null;
  let dist = 0;
  for (let i = 0; i < a.length; i++) {
    const x = parseInt(a[i]!, 16);
    const y = parseInt(b[i]!, 16);
    if (Number.isNaN(x) || Number.isNaN(y)) return null;
    let xor = x ^ y;
    while (xor > 0) {
      dist += xor & 1;
      xor >>= 1;
    }
  }
  return dist;
}

export function detectDuplicateReport(
  candidate: DuplicateCandidateInput,
  existingReports: Array<Report & { imageHashes?: string[]; perceptualHashes?: string[] }>,
  options: { radiusMeters?: number; timeWindowHours?: number } = {},
): DuplicateDetectionResult {
  const radiusMeters = options.radiusMeters ?? 50;
  const timeWindowHours = options.timeWindowHours ?? 72;
  const candidateTime = Date.parse(candidate.createdAtIso);
  const candidateHashes = new Set(candidate.sha256Hashes.map((h) => h.toLowerCase()));

  let bestScore = 0;
  let bestReportId: string | null = null;
  let bestReasons: string[] = [];

  for (const existing of existingReports) {
    if (existing.status === 'REJECTED' || existing.status === 'CANCELLED') continue;

    const reasons: string[] = [];
    let score = 0;

    const existingHashes = (existing.imageHashes ?? []).map((h) => h.toLowerCase());
    const exactImageMatch = existingHashes.some((h) => candidateHashes.has(h));
    if (exactImageMatch) {
      score = Math.max(score, 0.99);
      reasons.push('Exact image SHA-256 match with existing report.');
    }

    if (candidate.perceptualHashes?.length && existing.perceptualHashes?.length) {
      for (const p1 of candidate.perceptualHashes) {
        for (const p2 of existing.perceptualHashes) {
          const hd = hammingDistanceHex(p1, p2);
          if (hd !== null && hd <= 6) {
            score = Math.max(score, 0.88);
            reasons.push(`Near-identical perceptual image similarity (Hamming distance ${hd}).`);
          }
        }
      }
    }

    const distMeters = haversineDistanceMeters(
      candidate.latitude,
      candidate.longitude,
      existing.latitude,
      existing.longitude,
    );
    const hoursDiff = Math.abs(candidateTime - Date.parse(existing.createdAt)) / 3_600_000;
    const isActiveReport = existing.status !== 'COMPLETED' && existing.status !== 'DUPLICATE';

    if (distMeters <= radiusMeters && hoursDiff <= timeWindowHours && isActiveReport) {
      const spatialScore = Math.max(0.65, 0.92 - (distMeters / radiusMeters) * 0.25);
      score = Math.max(score, spatialScore);
      reasons.push(
        `Active report exists ${Math.round(distMeters)}m away submitted ${hoursDiff.toFixed(1)}h apart.`,
      );
    }

    if (score > bestScore) {
      bestScore = score;
      bestReportId = existing.id;
      bestReasons = reasons;
    }
  }

  return {
    isDuplicate: bestScore >= 0.85,
    duplicateScore: Number(bestScore.toFixed(4)),
    matchedReportId: bestReportId,
    reasons: bestReasons,
  };
}
