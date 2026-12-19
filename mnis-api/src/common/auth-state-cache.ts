import { Global, Injectable, Module } from '@nestjs/common';
import type { AuthUser } from './decorators';

/**
 * Short-lived, per-instance cache of the auth state the JWT strategy loads on every request
 * (role, active flag, password-change and phone-verification gates).
 *
 * Security model:
 *  - Only "fully cleared" states are cached (no pending password change, phone verified),
 *    so a user who just completed one of those steps is never blocked by a stale entry.
 *  - Restrictive changes (deactivation, deletion, password reset, phone change) call
 *    `invalidate()`/`clear()` so they apply immediately on this instance, and within
 *    TTL_MS on any other instance. Refresh tokens are revoked in the same transactions,
 *    so a deactivated user cannot obtain a new access token either.
 */
@Injectable()
export class AuthStateCache {
  static readonly TTL_MS = 10_000;
  private static readonly MAX_ENTRIES = 20_000;
  private readonly entries = new Map<string, { value: AuthUser; expiresAt: number }>();

  get(userId: string): AuthUser | undefined {
    const hit = this.entries.get(userId);
    if (!hit) return undefined;
    if (hit.expiresAt <= Date.now()) {
      this.entries.delete(userId);
      return undefined;
    }
    return hit.value;
  }

  set(user: AuthUser): void {
    if (user.mustChangePassword || user.phoneVerified === false) return;
    if (this.entries.size >= AuthStateCache.MAX_ENTRIES) {
      // Map preserves insertion order: drop the oldest entry.
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    this.entries.set(user.id, { value: user, expiresAt: Date.now() + AuthStateCache.TTL_MS });
  }

  invalidate(userId: string): void {
    this.entries.delete(userId);
  }

  clear(): void {
    this.entries.clear();
  }
}

@Global()
@Module({ providers: [AuthStateCache], exports: [AuthStateCache] })
export class AuthStateCacheModule {}
