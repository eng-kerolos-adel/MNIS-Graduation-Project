import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Buffers audit-log rows and writes them with one `createMany` per batch instead of one
 * INSERT per request. Flushes every FLUSH_MS, as soon as MAX_BATCH rows are queued, and on
 * shutdown, so no entry is dropped on a graceful stop. A failed batch is retried once.
 */
@Injectable()
export class AuditWriter implements OnApplicationShutdown {
  static readonly FLUSH_MS = 1_000;
  static readonly MAX_BATCH = 200;
  private readonly logger = new Logger('Audit');
  private queue: Prisma.AuditLogCreateManyInput[] = [];
  private timer: NodeJS.Timeout | null = null;
  private flushing: Promise<void> = Promise.resolve();

  constructor(private readonly prisma: PrismaService) {}

  enqueue(row: Prisma.AuditLogCreateManyInput): void {
    this.queue.push(row);
    if (this.queue.length >= AuditWriter.MAX_BATCH) {
      void this.flush();
    } else if (!this.timer) {
      this.timer = setTimeout(() => void this.flush(), AuditWriter.FLUSH_MS);
      this.timer.unref?.();
    }
  }

  flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (!this.queue.length) return this.flushing;
    const batch = this.queue;
    this.queue = [];
    this.flushing = this.flushing.then(() => this.write(batch, true));
    return this.flushing;
  }

  private async write(batch: Prisma.AuditLogCreateManyInput[], retry: boolean): Promise<void> {
    try {
      await this.prisma.auditLog.createMany({ data: batch });
    } catch (e) {
      if (retry) return this.write(batch, false);
      this.logger.error(`audit batch of ${batch.length} failed: ${(e as Error)?.message}`);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.flush();
  }
}
