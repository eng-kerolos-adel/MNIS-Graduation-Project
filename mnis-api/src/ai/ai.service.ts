import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { env } from '../config/env';
import { normalizeGovernorate } from '../common/egypt-geo.util';
import { TtlCache } from '../common/ttl-cache';
import { classifyClinicalSignal } from '../common/clinical-signal.util';

export interface LiveSignalRow {
  date: string;
  governorate: string;
  syndrome: string;
  count: number;
}

const LIVE_WINDOW_DAYS = 60;

/**
 * Talks to the ministry AI service (mnis-ai, Python/FastAPI).
 *
 * The AI service never sees patient data: this class sends it only anonymous daily counts
 * (date x governorate x syndrome) built from MNIS prescriptions, ER cases and visits, which it
 * blends with its synthetic national history. Calls are authenticated with a shared service key.
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger('AI');
  private readonly cache = new TtlCache();

  constructor(private readonly prisma: PrismaService) {}

  get configured(): boolean {
    return Boolean(env.AI_SERVICE_URL);
  }

  /** Anonymous daily signal counts from the last 60 days (cached 5 minutes). */
  liveSignals(): Promise<LiveSignalRow[]> {
    return this.cache.wrap('liveSignals', 300_000, () => this.collectLiveSignals());
  }

  private async collectLiveSignals(): Promise<LiveSignalRow[]> {
    const since = new Date(Date.now() - LIVE_WINDOW_DAYS * 86_400_000);
    const gov = { select: { governorate: true } };
    const [rx, er, visits] = await Promise.all([
      this.prisma.prescription.findMany({
        where: { createdAt: { gte: since }, status: { not: 'DRAFT' } },
        select: {
          createdAt: true,
          diagnosisEn: true,
          diagnosisAr: true,
          items: { select: { nameEn: true, nameAr: true } },
          patient: gov,
        },
        take: 20_000,
      }),
      this.prisma.erCase.findMany({
        where: { arrivedAt: { gte: since } },
        select: {
          arrivedAt: true,
          complaintEn: true,
          complaintAr: true,
          acuity: true,
          patient: gov,
        },
        take: 20_000,
      }),
      this.prisma.visit.findMany({
        where: { arrivedAt: { gte: since } },
        select: { arrivedAt: true, reasonEn: true, reasonAr: true, patient: gov },
        take: 20_000,
      }),
    ]);

    const counts = new Map<string, number>();
    const add = (
      when: Date,
      governorate: string | null | undefined,
      text: string,
      critical = false,
    ) => {
      const syndrome = classifyClinicalSignal(text);
      // The classifier's fallback bucket is "critical ER"; only real high-acuity ER cases belong there.
      if (syndrome === 'CRITICAL_ER_SURGE' && !critical) return;
      const code = normalizeGovernorate(governorate) ?? 'CAIRO';
      const key = `${when.toISOString().slice(0, 10)}|${code}|${syndrome}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    };
    for (const r of rx) {
      const items = r.items.map((i) => `${i.nameEn} ${i.nameAr}`).join(' ');
      add(r.createdAt, r.patient?.governorate, `${r.diagnosisEn} ${r.diagnosisAr} ${items}`);
    }
    for (const e of er) {
      add(e.arrivedAt, e.patient?.governorate, `${e.complaintEn} ${e.complaintAr}`, e.acuity <= 2);
    }
    for (const v of visits) {
      add(v.arrivedAt, v.patient?.governorate, `${v.reasonEn} ${v.reasonAr}`);
    }
    return [...counts.entries()].map(([key, count]) => {
      const [date, governorate, syndrome] = key.split('|');
      return { date, governorate, syndrome, count };
    });
  }

  /** Service status for the portal (never throws). */
  async status() {
    if (!this.configured) return { configured: false, reachable: false };
    try {
      const res = await fetch(`${env.AI_SERVICE_URL}/health`, {
        signal: AbortSignal.timeout(5000),
      });
      const body = (await res.json()) as Record<string, unknown>;
      return { configured: true, reachable: res.ok, ...body };
    } catch {
      return { configured: true, reachable: false };
    }
  }

  /** POSTs to the AI service with the live counts attached. */
  async call<T = Record<string, unknown>>(
    path: string,
    body: Record<string, unknown> = {},
  ): Promise<T> {
    if (!this.configured) {
      throw new ServiceUnavailableException('AI_SERVICE_UNAVAILABLE');
    }
    const live = await this.liveSignals();
    let res: Response;
    try {
      res = await fetch(`${env.AI_SERVICE_URL}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-service-key': env.AI_SERVICE_KEY ?? '' },
        body: JSON.stringify({ ...body, live }),
        signal: AbortSignal.timeout(env.AI_TIMEOUT_MS),
      });
    } catch (e) {
      this.logger.warn(`AI service ${path} unreachable: ${(e as Error).name}`);
      throw new ServiceUnavailableException('AI_SERVICE_UNAVAILABLE');
    }
    if (res.status === 400) {
      const detail = ((await res.json().catch(() => ({}))) as { detail?: string }).detail;
      throw new BadRequestException(detail ?? 'AI_BAD_REQUEST');
    }
    if (!res.ok) {
      this.logger.warn(`AI service ${path} answered ${res.status}`);
      throw new ServiceUnavailableException('AI_SERVICE_UNAVAILABLE');
    }
    return (await res.json()) as T;
  }

  /** Same as call() but cached briefly: dashboards refresh often, the numbers change daily. */
  cached<T = Record<string, unknown>>(
    path: string,
    body: Record<string, unknown> = {},
    ttlMs = 60_000,
  ): Promise<T> {
    return this.cache.wrap(`${path}:${JSON.stringify(body)}`, ttlMs, () =>
      this.call<T>(path, body),
    );
  }
}
