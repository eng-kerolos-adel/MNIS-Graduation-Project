import { Global, Injectable, Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditWriter } from './audit-writer.service';

export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;

export type AuthEvent =
  | 'LOGIN_SUCCESS'
  | 'LOGIN_FAILED'
  | 'LOGIN_LOCKED'
  | 'MFA_CHALLENGE_ISSUED'
  | 'MFA_SMS_FAILED'
  | 'MFA_RECOVERY_FAILED'
  | 'MFA_RECOVERY_CODE_USED'
  | 'MFA_ENABLED'
  | 'MFA_DISABLED'
  | 'MFA_RECOVERY_CODES_REGENERATED'
  | 'MFA_RESET_BY_ADMIN'
  | 'PASSWORD_CHANGED';

/**
 * Security events that happen outside an authenticated request (login, 2FA) and would otherwise
 * be invisible to the request audit interceptor. Rows land in the same AuditLog table with
 * method `AUTH`, the event name as path and resourceType `auth`, so one screen shows everything.
 */
@Injectable()
export class AuthAuditService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly writer: AuditWriter,
  ) {}

  record(userId: string | null, event: AuthEvent, meta?: { ip?: string; status?: number }): void {
    this.writer.enqueue({
      userId,
      method: 'AUTH',
      path: event,
      resourceType: 'auth',
      resourceId: userId,
      statusCode:
        meta?.status ?? (event.endsWith('FAILED') || event === 'LOGIN_LOCKED' ? 401 : 200),
      ip: meta?.ip ?? null,
    });
  }

  /** Counts a failed credential/second-factor attempt and locks the account after MAX_FAILED_LOGINS. */
  async recordFailure(
    userId: string,
    event: 'LOGIN_FAILED' | 'MFA_SMS_FAILED' | 'MFA_RECOVERY_FAILED',
    meta?: { ip?: string },
  ): Promise<void> {
    const u = await this.prisma.user.update({
      where: { id: userId },
      data: { failedLogins: { increment: 1 } },
      select: { failedLogins: true },
    });
    this.record(userId, event, meta);
    if (u.failedLogins >= MAX_FAILED_LOGINS) {
      await this.prisma.user.update({
        where: { id: userId },
        data: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) },
      });
      this.record(userId, 'LOGIN_LOCKED', meta);
    }
  }
}

@Global()
@Module({ providers: [AuditWriter, AuthAuditService], exports: [AuditWriter, AuthAuditService] })
export class AuditModule {}
