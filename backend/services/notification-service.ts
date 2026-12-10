import { randomUUID } from 'node:crypto';
import type { CleanSpotRepository } from '../database/repository.ts';
import type { NotificationItem } from '../../shared/types/domain.ts';
import type { EmailProvider } from '../../integrations/email-providers/email-adapter.ts';
import type { PushProvider } from '../../integrations/push-notifications/push-adapter.ts';

export class NotificationService {
  private readonly repo: CleanSpotRepository;
  private readonly emailProvider?: EmailProvider;
  private readonly pushProvider?: PushProvider;

  constructor(
    repo: CleanSpotRepository,
    adapters?: { emailProvider?: EmailProvider; pushProvider?: PushProvider },
  ) {
    this.repo = repo;
    this.emailProvider = adapters?.emailProvider;
    this.pushProvider = adapters?.pushProvider;
  }

  async notifyUser(params: {
    userId: string;
    notificationType: string;
    title: string;
    body: string;
    referenceType?: string;
    referenceId?: string;
  }): Promise<NotificationItem> {
    const item: NotificationItem = {
      id: randomUUID(),
      userId: params.userId,
      notificationType: params.notificationType,
      title: params.title,
      body: params.body,
      channel: 'in_app',
      referenceType: params.referenceType ?? null,
      referenceId: params.referenceId ?? null,
      isRead: false,
      readAt: null,
      createdAt: new Date().toISOString(),
    };

    const saved = await this.repo.createNotification(item);

    if (this.pushProvider?.isConfigured()) {
      await this.pushProvider.send({
        userId: params.userId,
        title: params.title,
        body: params.body,
      });
    }

    return saved;
  }

  async notifyEmailIfConfigured(to: string, subject: string, text: string): Promise<void> {
    if (this.emailProvider?.isConfigured()) {
      await this.emailProvider.send({ to, subject, text });
    }
  }
}
