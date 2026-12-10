export interface SyntheticDetectionResult {
  classification: 'likely_real' | 'uncertain' | 'likely_synthetic' | 'unverified';
  confidence: number | null;
  detectionMethod: string;
  reviewStatus: 'passed' | 'human_review_required' | 'rejected';
  isConfigured: boolean;
}

export interface SyntheticImageDetector {
  isConfigured(): boolean;
  detect(input: { storagePath: string; sha256Hash: string; mimeType: string }): Promise<SyntheticDetectionResult>;
}

export class UnconfiguredSyntheticDetector implements SyntheticImageDetector {
  isConfigured(): boolean {
    return false;
  }

  async detect(): Promise<SyntheticDetectionResult> {
    return {
      classification: 'unverified',
      confidence: null,
      detectionMethod: 'unconfigured_provider_fallback',
      reviewStatus: 'human_review_required',
      isConfigured: false,
    };
  }
}
