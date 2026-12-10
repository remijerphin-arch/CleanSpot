export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface EmailDeliveryResult {
  delivered: boolean;
  provider: string;
  messageId?: string;
  reason?: string;
}

export interface EmailProvider {
  readonly providerName: string;
  isConfigured(): boolean;
  send(msg: EmailMessage): Promise<EmailDeliveryResult>;
}

export class UnconfiguredEmailProvider implements EmailProvider {
  readonly providerName = 'unconfigured';

  isConfigured(): boolean {
    return false;
  }

  async send(msg: EmailMessage): Promise<EmailDeliveryResult> {
    return {
      delivered: false,
      provider: this.providerName,
      reason: `Email provider not configured; skipped delivery to ${msg.to}.`,
    };
  }
}

export class ResendEmailProvider implements EmailProvider {
  readonly providerName = 'resend';
  private readonly apiKey: string;
  private readonly fromAddress: string;

  constructor(
    apiKey: string = process.env.RESEND_API_KEY || process.env.EMAIL_API_KEY || '',
    fromAddress: string = process.env.EMAIL_FROM || 'CleanSpot <onboarding@resend.dev>',
  ) {
    this.apiKey = apiKey.trim();
    this.fromAddress = fromAddress.trim();
  }

  isConfigured(): boolean {
    return this.apiKey.length > 0;
  }

  private async postEmail(from: string, msg: EmailMessage): Promise<{ ok: boolean; status: number; bodyText: string; id?: string }> {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [msg.to],
        subject: msg.subject,
        text: msg.text,
        ...(msg.html ? { html: msg.html } : {}),
      }),
    });
    const bodyText = await res.text();
    if (!res.ok) {
      return { ok: false, status: res.status, bodyText };
    }
    try {
      const parsed = JSON.parse(bodyText) as { id?: string };
      return { ok: true, status: res.status, bodyText, id: parsed.id };
    } catch {
      return { ok: true, status: res.status, bodyText };
    }
  }

  async send(msg: EmailMessage): Promise<EmailDeliveryResult> {
    if (!this.isConfigured()) {
      return {
        delivered: false,
        provider: this.providerName,
        reason: 'RESEND_API_KEY / EMAIL_API_KEY is not configured.',
      };
    }

    const preferredFrom = this.fromAddress.endsWith('.local') || this.fromAddress.endsWith('.local>')
      ? 'CleanSpot <onboarding@resend.dev>'
      : this.fromAddress;

    try {
      let attempt = await this.postEmail(preferredFrom, msg);
      if (!attempt.ok && preferredFrom !== 'CleanSpot <onboarding@resend.dev>') {
        attempt = await this.postEmail('CleanSpot <onboarding@resend.dev>', msg);
      }

      if (!attempt.ok) {
        return {
          delivered: false,
          provider: this.providerName,
          reason: `Resend rejected delivery (${attempt.status}): ${attempt.bodyText}`,
        };
      }

      return {
        delivered: true,
        provider: this.providerName,
        messageId: attempt.id,
      };
    } catch (err) {
      return {
        delivered: false,
        provider: this.providerName,
        reason: err instanceof Error ? err.message : 'Resend network request failed.',
      };
    }
  }
}
