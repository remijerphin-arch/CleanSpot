import type { SupportedLocale } from '../../shared/types/domain.ts';

export type VoiceIntent =
  | 'report_garbage'
  | 'find_nearby_hotspots'
  | 'open_cleanup_tasks'
  | 'check_rewards_wallet'
  | 'emergency_hazard_help'
  | 'unknown';

export interface VoiceCommandResult {
  operational: boolean;
  locale: SupportedLocale;
  intent: VoiceIntent;
  message: string;
}

export interface VoiceAssistantProvider {
  isConfigured(): boolean;
  parseTranscript(transcript: string, locale: SupportedLocale): Promise<VoiceCommandResult>;
}

export class UnconfiguredVoiceAssistant implements VoiceAssistantProvider {
  isConfigured(): boolean {
    return false;
  }

  async parseTranscript(_transcript: string, locale: SupportedLocale): Promise<VoiceCommandResult> {
    return {
      operational: false,
      locale,
      intent: 'unknown',
      message: 'Speech-to-intent provider is not yet configured; architecture ready for Whisper / Cloud Speech.',
    };
  }
}
