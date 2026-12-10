import type { WasteCategory } from '../../shared/constants/waste-categories.ts';

export interface AiVisionAnalysisRequest {
  imageBase64OrUrl: string;
  mimeType: string;
  contextHint?: string;
}

export interface AiWasteVisionResponse {
  providerName: string;
  wasteDetected: boolean;
  predictedCategory: WasteCategory;
  confidence: number;
  estimatedSeverity: 'low' | 'medium' | 'high' | 'critical';
  rawLabels: string[];
}

export interface AiBeforeAfterComparisonRequest {
  beforeImageUrlOrBase64: string;
  afterImageUrlOrBase64: string;
}

export interface AiBeforeAfterComparisonResponse {
  providerName: string;
  sameLocation: boolean;
  wasteReduced: boolean;
  confidence: number;
  notes: string;
}

export interface AiVisionProvider {
  readonly providerName: string;
  isConfigured(): boolean;
  analyzeWasteImage(req: AiVisionAnalysisRequest): Promise<AiWasteVisionResponse>;
  compareBeforeAfter(req: AiBeforeAfterComparisonRequest): Promise<AiBeforeAfterComparisonResponse>;
}

export class UnconfiguredVisionProvider implements AiVisionProvider {
  readonly providerName = 'unconfigured';

  isConfigured(): boolean {
    return false;
  }

  async analyzeWasteImage(): Promise<AiWasteVisionResponse> {
    throw new Error(
      'CONFIGURATION_REQUIRED: No AI vision provider configured (set AI_VISION_PROVIDER and AI_PROVIDER_API_KEY).',
    );
  }

  async compareBeforeAfter(): Promise<AiBeforeAfterComparisonResponse> {
    throw new Error(
      'CONFIGURATION_REQUIRED: No AI vision provider configured for before/after verification.',
    );
  }
}
