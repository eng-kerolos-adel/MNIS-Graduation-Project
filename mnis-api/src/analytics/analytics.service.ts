import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AiService } from '../ai/ai.service';

// --- Service ---
@Injectable()
export class AnalyticsService {
  private overviewCache?: {
    expires: number;
    data: Awaited<ReturnType<AnalyticsService['computeOverview']>>;
  };
  private kpisCache?: {
    expires: number;
    data: Awaited<ReturnType<AnalyticsService['computeKpis']>>;
  };

  constructor(
    private prisma: PrismaService,
    private ai: AiService,
  ) {}

  async getOverview() {
    if (this.overviewCache && this.overviewCache.expires > Date.now()) {
      return this.overviewCache.data;
    }
    const data = await this.computeOverview();
    this.overviewCache = { expires: Date.now() + 10_000, data };
    return data;
  }

  private async computeOverview() {
    const [totalPatients, totalDoctors, totalPrescriptions, totalLabSamples] = await Promise.all([
      this.prisma.patient.count(),
      this.prisma.user.count({ where: { role: 'DOCTOR', isActive: true } }),
      this.prisma.prescription.count(),
      this.prisma.labSample.count(),
    ]);

    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const [patientsThisMonth, prescriptionsThisMonth, samplesThisMonth] = await Promise.all([
      this.prisma.patient.count({ where: { createdAt: { gte: startOfMonth } } }),
      this.prisma.prescription.count({ where: { createdAt: { gte: startOfMonth } } }),
      this.prisma.labSample.count({ where: { collectedAt: { gte: startOfMonth } } }),
    ]);

    const insuredCount = await this.prisma.patient.count({ where: { insuranceActive: true } });
    const insuranceCoverageOverall = totalPatients > 0 ? (insuredCount / totalPatients) * 100 : 0;

    return {
      totalPatients,
      totalDoctors,
      totalPrescriptions,
      totalLabSamples,
      patientsThisMonth,
      prescriptionsThisMonth,
      samplesThisMonth,
      insuranceCoverageOverall,
    };
  }

  async getUhiaCoverage() {
    const rawData = await this.prisma.patient.groupBy({
      by: ['governorate', 'insuranceActive'],
      _count: { id: true },
      where: { governorate: { not: null } },
    });

    const map = new Map<string, { total: number; insured: number }>();

    for (const row of rawData) {
      if (!row.governorate) continue;
      if (!map.has(row.governorate)) {
        map.set(row.governorate, { total: 0, insured: 0 });
      }
      const entry = map.get(row.governorate)!;
      entry.total += row._count.id;
      if (row.insuranceActive) {
        entry.insured += row._count.id;
      }
    }

    const breakdown = Array.from(map.entries()).map(([governorate, data]) => ({
      governorate,
      total: data.total,
      insured: data.insured,
      coveragePct: data.total > 0 ? (data.insured / data.total) * 100 : 0,
    }));

    const overallTotal = breakdown.reduce((sum, item) => sum + item.total, 0);
    const overallInsured = breakdown.reduce((sum, item) => sum + item.insured, 0);

    return {
      overallTotal,
      overallInsured,
      overallCoveragePct: overallTotal > 0 ? (overallInsured / overallTotal) * 100 : 0,
      breakdown,
    };
  }

  async getGisEpidemiology() {
    // Aggregated in PostgreSQL: one row per governorate instead of loading every patient.
    // Rows without a governorate are counted under 'Cairo' (previous behaviour). JSON columns may
    // hold either an array or a JSON-encoded string of an array.
    const nonEmpty = (col: string) =>
      `CASE jsonb_typeof("${col}")
         WHEN 'array' THEN jsonb_array_length("${col}") > 0
         WHEN 'string' THEN coalesce(nullif(trim("${col}" #>> '{}'), ''), '[]') <> '[]'
         ELSE false END`;
    const rows = await this.prisma.$queryRawUnsafe<
      Array<{
        governorate: string;
        patientCount: number;
        chronicConditionsCount: number;
        allergiesCount: number;
      }>
    >(`
      SELECT coalesce(nullif("governorate", ''), 'Cairo') AS "governorate",
             count(*)::int AS "patientCount",
             count(*) FILTER (WHERE ${nonEmpty('chronicConditions')})::int AS "chronicConditionsCount",
             count(*) FILTER (WHERE ${nonEmpty('allergies')})::int AS "allergiesCount"
      FROM "Patient"
      GROUP BY 1`);
    return rows;
  }

  async getFraudDetection() {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

    const dispensedItems = await this.prisma.prescriptionItem.groupBy({
      by: ['nameEn', 'nameAr'],
      _count: { id: true },
      where: {
        prescription: {
          status: 'DISPENSED',
          dispensedAt: { gte: thirtyDaysAgo },
        },
      },
      having: {
        id: { _count: { gte: 2 } },
      },
    });

    const recentRx = await this.prisma.prescription.findMany({
      where: { createdAt: { gte: fourteenDaysAgo }, status: { notIn: ['DRAFT', 'REJECTED'] } },
      include: { patient: { select: { mti: true, fullNameEn: true, fullNameAr: true } } },
    });

    const patientStats = new Map<string, { mti: string; rxCount: number; doctors: Set<string> }>();
    for (const rx of recentRx) {
      const key = rx.patient?.mti || rx.patientId;
      if (!patientStats.has(key)) {
        patientStats.set(key, { mti: key, rxCount: 0, doctors: new Set() });
      }
      const entry = patientStats.get(key)!;
      entry.rxCount++;
      entry.doctors.add(rx.physicianId);
    }

    const multiDoctorPrescriptions = Array.from(patientStats.entries())
      .filter(([_, stats]) => stats.doctors.size >= 2)
      .map(([patientId, stats]) => ({
        patientId,
        rxCount: stats.rxCount,
        uniqueDoctors: stats.doctors.size,
        doctorCount: stats.doctors.size,
      }));

    const rapidRefills = await this.prisma.renewalRequest.findMany({
      where: {
        createdAt: { gte: thirtyDaysAgo },
      },
      include: {
        patient: { select: { mti: true, fullNameAr: true, fullNameEn: true } },
        prescription: { select: { code: true, createdAt: true, patientId: true } },
      },
    });

    const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
    const flaggedRefills = rapidRefills
      .filter((r) => r.createdAt.getTime() - r.prescription.createdAt.getTime() <= SEVEN_DAYS_MS)
      .map((r) => ({
        id: `${r.prescription.code} (${r.patient.mti})`,
        renewalId: r.id,
        patientId: r.prescription.patientId,
        daysSinceIssued: Math.max(
          0,
          Math.round((r.createdAt.getTime() - r.prescription.createdAt.getTime()) / 86_400_000),
        ),
      }));

    return {
      repeatedDispensing: dispensedItems.map((d) => ({
        nameEn: d.nameEn,
        nameAr: d.nameAr,
        count: d._count.id,
      })),
      multiDoctorPrescriptions,
      rapidRefills: flaggedRefills,
    };
  }

  async getDrugIntelligence() {
    const topPrescribed = await this.prisma.prescriptionItem.groupBy({
      by: ['nameEn'],
      _count: { id: true },
      orderBy: { _count: { id: 'desc' } },
      take: 20,
    });

    const topDispensed = await this.prisma.prescriptionItem.groupBy({
      by: ['nameEn'],
      where: { prescription: { status: 'DISPENSED' } },
      _count: { id: true },
      orderBy: { _count: { id: 'desc' } },
      take: 10,
    });

    const chronicCount = await this.prisma.prescription.count({ where: { isChronic: true } });
    const acuteCount = await this.prisma.prescription.count({ where: { isChronic: false } });

    return {
      topPrescribed: topPrescribed.map((t) => ({ nameEn: t.nameEn, count: t._count.id })),
      topDispensed: topDispensed.map((t) => ({ nameEn: t.nameEn, count: t._count.id })),
      chronicRatio: { chronic: chronicCount, acute: acuteCount },
    };
  }

  async getFacilityCapacity() {
    const beds = await this.prisma.bed.groupBy({
      by: ['wardEn', 'status'],
      _count: { id: true },
    });

    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const [orCasesCompleted, orCasesTotal] = await Promise.all([
      this.prisma.orCase.count({
        where: { status: 'COMPLETED', scheduledStart: { gte: startOfMonth } },
      }),
      this.prisma.orCase.count({
        where: { status: { not: 'CANCELLED' }, scheduledStart: { gte: startOfMonth } },
      }),
    ]);

    const bloodUnits = await this.prisma.bloodUnit.groupBy({
      by: ['bloodType'],
      where: { status: 'AVAILABLE' },
      _count: { id: true },
    });

    return {
      beds: beds.map((b) => ({ wardEn: b.wardEn, status: b.status, count: b._count.id })),
      orCompletionRate: orCasesTotal > 0 ? (orCasesCompleted / orCasesTotal) * 100 : 0,
      bloodUnitsAvailable: bloodUnits.map((b) => ({ bloodType: b.bloodType, count: b._count.id })),
    };
  }

  async getKpis() {
    if (this.kpisCache && this.kpisCache.expires > Date.now()) {
      return this.kpisCache.data;
    }
    const data = await this.computeKpis();
    this.kpisCache = { expires: Date.now() + 10_000, data };
    return data;
  }

  private async computeKpis() {
    const [
      totalBeds,
      occupiedBeds,
      erOpen,
      erCritical,
      rxDraft,
      rxSigned,
      rxVerified,
      rxDispensed,
      rxRejected,
      labOpen,
      clinicsWaiting,
    ] = await Promise.all([
      this.prisma.bed.count(),
      this.prisma.bed.count({ where: { status: 'OCCUPIED' } }),
      this.prisma.erCase.count({
        where: { status: { in: ['TRIAGE', 'IN_TREATMENT', 'AWAITING_BED'] } },
      }),
      this.prisma.erCase.count({
        where: { acuity: 1, status: { in: ['TRIAGE', 'IN_TREATMENT', 'AWAITING_BED'] } },
      }),
      this.prisma.prescription.count({ where: { status: 'DRAFT' } }),
      this.prisma.prescription.count({ where: { status: 'SIGNED' } }),
      this.prisma.prescription.count({ where: { status: 'VERIFIED' } }),
      this.prisma.prescription.count({ where: { status: 'DISPENSED' } }),
      this.prisma.prescription.count({ where: { status: 'REJECTED' } }),
      this.prisma.labSample.count({ where: { status: { notIn: ['VERIFIED', 'REJECTED'] } } }),
      this.prisma.visit.count({ where: { status: 'WAITING' } }),
    ]);

    return {
      beds: {
        total: totalBeds,
        occupied: occupiedBeds,
        occupancyPct: totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0,
      },
      er: { open: erOpen, critical: erCritical },
      prescriptions: {
        DRAFT: rxDraft,
        SIGNED: rxSigned,
        VERIFIED: rxVerified,
        DISPENSED: rxDispensed,
        REJECTED: rxRejected,
      },
      lab: { openSamples: labOpen },
      clinics: { waiting: clinicsWaiting },
      generatedAt: new Date().toISOString(),
    };
  }

  // --- Ministry of Health & Population (MoHP) Real-Time Strategic Decisions Engine ---
  /**
   * Ministry decision room, built only from real data:
   *  - live counts from the database;
   *  - outbreak alerts and recommended decisions from the ministry AI service (empty, with
   *    `aiAvailable: false`, when that service is not reachable);
   *  - national medicine reserves: stock on hand across pharmacies versus what was actually
   *    dispensed in the last 30 days.
   */
  async getQuadMinistries() {
    const since30 = new Date(Date.now() - 30 * 86_400_000);
    const [citizens, visits, erCases, labSamples, bloodAvailable, stock, dispensed, gis] =
      await Promise.all([
        this.prisma.patient.count(),
        this.prisma.visit.count(),
        this.prisma.erCase.count(),
        this.prisma.labSample.count(),
        this.prisma.bloodUnit.count({
          where: { status: 'AVAILABLE', expiresAt: { gt: new Date() } },
        }),
        this.prisma.drugInventory.findMany({
          where: { OR: [{ expiryDate: null }, { expiryDate: { gt: new Date() } }] },
          select: { id: true, nameEn: true, nameAr: true, quantity: true, reorderAt: true },
        }),
        this.prisma.prescriptionItem.findMany({
          where: {
            dispensedInventoryId: { not: null },
            prescription: { dispensedAt: { gte: since30 } },
          },
          select: { dispensedInventoryId: true, quantity: true },
        }),
        this.getGisEpidemiology(),
      ]);

    // Medicine reserves grouped by name across all pharmacies.
    const usedByLine = new Map<string, number>();
    for (const d of dispensed)
      usedByLine.set(
        d.dispensedInventoryId!,
        (usedByLine.get(d.dispensedInventoryId!) ?? 0) + d.quantity,
      );
    const byDrug = new Map<
      string,
      { nameEn: string; nameAr: string; onHand: number; reorderAt: number; used30d: number }
    >();
    for (const line of stock) {
      const key = line.nameEn.trim().toLowerCase();
      const row = byDrug.get(key) ?? {
        nameEn: line.nameEn,
        nameAr: line.nameAr,
        onHand: 0,
        reorderAt: 0,
        used30d: 0,
      };
      row.onHand += line.quantity;
      row.reorderAt += line.reorderAt;
      row.used30d += usedByLine.get(line.id) ?? 0;
      byDrug.set(key, row);
    }
    const strategicDrugReserves = [...byDrug.values()]
      .map((d) => {
        const perDay = d.used30d / 30;
        const days = perDay > 0 ? Math.round(d.onHand / perDay) : null;
        const status =
          d.onHand <= d.reorderAt || (days !== null && days < 14) ? 'REORDER_TRIGGERED' : 'OPTIMAL';
        return {
          category: `${d.nameEn} (${d.nameAr})`,
          unitsOnHand: d.onHand,
          dispensedLast30Days: d.used30d,
          /** Days the national stock lasts at the last 30 days' pace (null = nothing dispensed yet). */
          nationalStockDays: days,
          status,
        };
      })
      .sort((a, b) =>
        a.status === b.status
          ? (a.nationalStockDays ?? 1e9) - (b.nationalStockDays ?? 1e9)
          : a.status === 'REORDER_TRIGGERED'
            ? -1
            : 1,
      )
      .slice(0, 12);

    // Alerts and decisions from the ministry AI (never invented here).
    let outbreakAlerts: unknown[] = [];
    let strategicDecisions: unknown[] = [];
    let aiAvailable = false;
    let dataNotice: unknown = null;
    if (this.ai.configured) {
      try {
        const [alerts, recs] = await Promise.all([
          this.ai.cached<{ alerts: Array<Record<string, any>>; dataNotice: unknown }>('/v1/alerts'),
          this.ai.cached<{ recommendations: Array<Record<string, any>> }>('/v1/recommendations'),
        ]);
        aiAvailable = true;
        dataNotice = alerts.dataNotice;
        outbreakAlerts = alerts.alerts.slice(0, 8).map((a) => ({
          governorate: `${a.governorate.en} (${a.governorate.ar})`,
          syndrome: `${a.syndrome.en} (${a.syndrome.ar})`,
          zScore: a.zScore,
          status: a.level === 'CRITICAL' ? 'CRITICAL_OUTBREAK' : a.level,
          activeCases: a.observed7d,
          baseline: a.expected7d,
        }));
        strategicDecisions = recs.recommendations.slice(0, 6).map((r) => ({
          id: r.id,
          priority: r.priority === 'MEDIUM' ? 'NORMAL' : r.priority,
          domainAr: r.ownerAr,
          domainEn: r.ownerEn,
          titleAr: r.titleAr,
          titleEn: r.titleEn,
          rationaleAr: r.rationaleAr,
          rationaleEn: r.rationaleEn,
          actionAr: (r.actionsAr ?? []).join('، '),
          actionEn: (r.actionsEn ?? []).join('; '),
        }));
      } catch {
        aiAvailable = false;
      }
    }

    return {
      timestamp: new Date().toISOString(),
      activeSystemCoverage: citizens,
      aiAvailable,
      dataNotice,
      mohp: {
        liveDbMetrics: {
          registeredCitizens: citizens,
          activeVisits: visits,
          activeErCases: erCases,
          labSamplesProcessed: labSamples,
          availableBloodUnits: bloodAvailable,
        },
        outbreakAlerts,
        governorateBreakdown: gis,
        strategicDrugReserves,
        strategicDecisions,
      },
    };
  }
}
