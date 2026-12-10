export interface PushPayload {
  userId: string;
  title: string;
  body: string;
  data?: Record<string, string>;
}

export interface PushProvider {
  readonly providerName: string;
  isConfigured(): boolean;
  send(payload: PushPayload): Promise<{ delivered: boolean; reason?: string }>;
}

export class UnconfiguredPushProvider implements PushProvider {
  readonly providerName = 'unconfigured';
  isConfigured(): boolean {
    return false;
  }
  async send(payload: PushPayload): Promise<{ delivered: boolean; reason: string }> {
    return {
      delivered: false,
      reason: `Push provider not configured; notification queued in-app for ${payload.userId}.`,
    };
  }
}
