import type { AiVisionProvider } from '../../integrations/ai-providers/provider-interface.ts';
import type { WasteCategory } from '../../shared/constants/waste-categories.ts';

export interface WasteClassificationOutcome {
  providerName: string;
  isConfigured: boolean;
  wasteDetected: boolean | null;
  predictedCategory: WasteCategory | null;
  confidence: number | null;
  reviewRecommendation: 'auto_pass' | 'human_review_required';
}

export class WasteClassificationService {
  private readonly provider: AiVisionProvider;

  constructor(provider: AiVisionProvider) {
    this.provider = provider;
  }

  async classifyReportImage(params: {
    imageBase64OrUrl: string;
    mimeType: string;
    userSelectedCategory: WasteCategory;
  }): Promise<WasteClassificationOutcome> {
    if (!this.provider.isConfigured()) {
      return {
        providerName: this.provider.providerName,
        isConfigured: false,
        wasteDetected: null,
        predictedCategory: null,
        confidence: null,
        reviewRecommendation: 'human_review_required',
      };
    }

    const res = await this.provider.analyzeWasteImage({
      imageBase64OrUrl: params.imageBase64OrUrl,
      mimeType: params.mimeType,
      contextHint: `Citizen suggested category: ${params.userSelectedCategory}`,
    });

    return {
      providerName: res.providerName,
      isConfigured: true,
      wasteDetected: res.wasteDetected,
      predictedCategory: res.predictedCategory,
      confidence: res.confidence,
      reviewRecommendation: res.wasteDetected && res.confidence >= 0.78 ? 'auto_pass' : 'human_review_required',
    };
  }
}
