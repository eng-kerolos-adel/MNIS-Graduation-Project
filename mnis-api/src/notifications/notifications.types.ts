import { NotifType } from '@prisma/client';

export interface PortalNotificationItem {
  id: string;
  userId: string;
  type: NotifType;
  titleEn: string;
  titleAr: string;
  bodyEn: string;
  bodyAr: string;
  data: Record<string, unknown>;
  sentAt: Date | string;
  readAt: Date | string | null;
}
