/**
 * Small in-memory TTL cache for expensive, read-only aggregates (dashboards, analytics).
 * `wrap()` also de-duplicates concurrent computations of the same key, so a burst of
 * dashboard loads triggers one database round instead of one per request.
 * Values are per-instance and must never hold per-user data unless the key includes the user.
 */
export class TtlCache {
  private readonly values = new Map<string, { value: unknown; expiresAt: number }>();
  private readonly inflight = new Map<string, Promise<unknown>>();

  async wrap<T>(key: string, ttlMs: number, compute: () => Promise<T>): Promise<T> {
    const hit = this.values.get(key);
    if (hit && hit.expiresAt > Date.now()) return hit.value as T;
    const running = this.inflight.get(key);
    if (running) return running as Promise<T>;
    const p = compute()
      .then((value) => {
        this.values.set(key, { value, expiresAt: Date.now() + ttlMs });
        return value;
      })
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, p);
    return p;
  }

  invalidate(prefix = ''): void {
    for (const k of this.values.keys()) if (k.startsWith(prefix)) this.values.delete(k);
  }
}
