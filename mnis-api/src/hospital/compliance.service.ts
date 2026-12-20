import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators';
import { facilityWhere } from '../facilities/facility-scope';

const pct = (part: number, whole: number) =>
  whole > 0 ? Number(((part / whole) * 100).toFixed(1)) : 0;

/** Monthly quality indicators of the staff member's hospital, all computed from its own records. */
@Injectable()
export class ComplianceService {
  constructor(private readonly prisma: PrismaService) {}

  async metrics(u: AuthUser) {
    const scope = facilityWhere(u);
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const thisMonth = { gte: monthStart };

    const [visits, beds, erByStatus, erAcuity, orByStatus] = await Promise.all([
      this.prisma.visit.findMany({
        where: { ...scope, arrivedAt: thisMonth, calledAt: { not: null } },
        select: { arrivedAt: true, calledAt: true },
      }),
      this.prisma.bed.groupBy({ by: ['status'], where: scope, _count: { _all: true } }),
      this.prisma.erCase.groupBy({
        by: ['status'],
        where: { ...scope, arrivedAt: thisMonth },
        _count: { _all: true },
      }),
      this.prisma.erCase.aggregate({
        where: { ...scope, arrivedAt: thisMonth },
        _avg: { acuity: true },
      }),
      this.prisma.orCase.groupBy({
        by: ['status'],
        where: { ...scope, scheduledStart: { gte: monthStart, lt: now } },
        _count: { _all: true },
      }),
    ]);

    const waitMs = visits.reduce((s, v) => s + (v.calledAt!.getTime() - v.arrivedAt.getTime()), 0);
    const totalBeds = beds.reduce((s, b) => s + b._count._all, 0);
    const occupied = beds.find((b) => b.status === 'OCCUPIED')?._count._all ?? 0;
    const er = (s: string) => erByStatus.find((r) => r.status === s)?._count._all ?? 0;
    const erTotal = erByStatus.reduce((s, r) => s + r._count._all, 0);
    const or = (s: string) => orByStatus.find((r) => r.status === s)?._count._all ?? 0;
    const orDue = orByStatus.reduce((s, r) => s + r._count._all, 0);

    return {
      avgWaitMinutes: visits.length ? Math.round(waitMs / visits.length / 60_000) : 0,
      bedOccupancyPct: pct(occupied, totalBeds),
      totalBeds,
      occupiedBeds: occupied,
      erCasesThisMonth: erTotal,
      totalAdmissionsThisMonth: er('ADMITTED'),
      erAdmissionRate: pct(er('ADMITTED'), erTotal),
      /** Share of ER patients transferred out to another facility. */
      erReferredOutRate: pct(er('REFERRED'), erTotal),
      avgErAcuity: Number((erAcuity._avg.acuity ?? 0).toFixed(1)),
      orCasesThisMonth: orDue,
      /** Of the operations due so far this month, the share completed. */
      orCompletionRate: pct(or('COMPLETED'), orDue),
      orCancelledThisMonth: or('CANCELLED'),
    };
  }
}
