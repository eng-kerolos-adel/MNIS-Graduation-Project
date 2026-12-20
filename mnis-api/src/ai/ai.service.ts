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
import { DrugClassKey, drugClassOf } from '../common/drug-class.util';

export interface LiveSignalRow {
  date: string;
  governorate: string;
  syndrome: string;
  count: number;
}

const LIVE_WINDOW_DAYS = 60;
const ICU_WARD = /\bicu\b|intensive|critical care|عناية|رعاية مركزة|الرعاية الحرجة/i;

export interface CapacityRow {
  governorate: string;
  beds: number;
  occupied: number;
  icuBeds: number;
  icuOccupied: number;
}

export interface SupplyRow {
  drugClass: string;
  stockUnits: number;
  dispensed30d: number;
}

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
    const [rx, er, visits, labs] = await Promise.all([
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
      // Lab samples with an abnormal result are a signal for the panel's disease group.
      this.prisma.labSample.findMany({
        where: {
          collectedAt: { gte: since },
          results: { some: { flag: { in: ['HIGH', 'LOW', 'CRITICAL'] } } },
        },
        select: { collectedAt: true, panelEn: true, panelAr: true, patient: gov },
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
      // A patient without a known governorate is not attributed anywhere (never defaulted).
      const code = normalizeGovernorate(governorate);
      if (!code) return;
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
    for (const l of labs) {
      add(l.collectedAt, l.patient?.governorate, `${l.panelEn} ${l.panelAr}`);
    }
    for (const v of visits) {
      add(v.arrivedAt, v.patient?.governorate, `${v.reasonEn} ${v.reasonAr}`);
    }
    return [...counts.entries()].map(([key, count]) => {
      const [date, governorate, syndrome] = key.split('|');
      return { date, governorate, syndrome, count };
    });
  }

  /** Real bed occupancy per governorate, from hospitals' own beds (ICU = wards named ICU / عناية). */
  capacity(): Promise<CapacityRow[]> {
    return this.cache.wrap('capacity', 300_000, async () => {
      const beds = await this.prisma.bed.findMany({
        where: { facility: { type: 'HOSPITAL', isActive: true, governorate: { not: null } } },
        select: {
          status: true,
          wardEn: true,
          wardAr: true,
          facility: { select: { governorate: true } },
        },
      });
      const byGov = new Map<string, CapacityRow>();
      for (const b of beds) {
        const code = normalizeGovernorate(b.facility?.governorate);
        if (!code) continue;
        const row = byGov.get(code) ?? {
          governorate: code,
          beds: 0,
          occupied: 0,
          icuBeds: 0,
          icuOccupied: 0,
        };
        const occupied = b.status === 'OCCUPIED';
        row.beds += 1;
        if (occupied) row.occupied += 1;
        if (ICU_WARD.test(`${b.wardEn} ${b.wardAr}`)) {
          row.icuBeds += 1;
          if (occupied) row.icuOccupied += 1;
        }
        byGov.set(code, row);
      }
      return [...byGov.values()];
    });
  }

  /** Real national stock and 30-day dispensing per drug class, from pharmacies' own stock. */
  supply(): Promise<SupplyRow[]> {
    return this.cache.wrap('supply', 300_000, async () => {
      const since = new Date(Date.now() - 30 * 86_400_000);
      const [stock, dispensed] = await Promise.all([
        this.prisma.drugInventory.findMany({
          where: {
            facilityId: { not: null },
            OR: [{ expiryDate: null }, { expiryDate: { gt: new Date() } }],
          },
          select: { id: true, nameEn: true, nameAr: true, quantity: true },
        }),
        this.prisma.prescriptionItem.findMany({
          where: {
            dispensedInventoryId: { not: null },
            prescription: { dispensedAt: { gte: since } },
          },
          select: { nameEn: true, nameAr: true, quantity: true },
        }),
      ]);
      const rows = new Map<DrugClassKey, SupplyRow>();
      const get = (k: DrugClassKey) =>
        rows.get(k) ?? rows.set(k, { drugClass: k, stockUnits: 0, dispensed30d: 0 }).get(k)!;
      for (const s of stock) {
        const k = drugClassOf(`${s.nameEn} ${s.nameAr}`);
        if (k) get(k).stockUnits += s.quantity;
      }
      for (const d of dispensed) {
        const k = drugClassOf(`${d.nameEn} ${d.nameAr}`);
        if (k) get(k).dispensed30d += d.quantity;
      }
      return [...rows.values()];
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
    const [live, capacity, supply] = await Promise.all([
      this.liveSignals(),
      this.capacity(),
      this.supply(),
    ]);
    let res: Response;
    try {
      res = await fetch(`${env.AI_SERVICE_URL}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-service-key': env.AI_SERVICE_KEY ?? '' },
        body: JSON.stringify({ ...body, live, capacity, supply }),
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
