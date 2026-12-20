import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators';
import { isNational, myFacilityId } from '../facilities/facility-scope';

/** Monthly performance of the caller's lab: volume, turnaround, abnormal rate, top panels. */
@Injectable()
export class LabAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async monthly(u: AuthUser) {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const mine: Prisma.LabSampleWhereInput = isNational(u)
      ? {}
      : { labFacilityId: myFacilityId(u) };
    const inMonth: Prisma.LabSampleWhereInput = { ...mine, collectedAt: { gte: monthStart } };

    const [total, verified, results, abnormal, byStatus, panels] = await Promise.all([
      this.prisma.labSample.count({ where: inMonth }),
      this.prisma.labSample.findMany({
        where: { ...inMonth, status: 'VERIFIED', verifiedAt: { not: null } },
        select: { collectedAt: true, verifiedAt: true },
      }),
      this.prisma.labResult.count({ where: { sample: inMonth } }),
      this.prisma.labResult.count({
        where: { sample: inMonth, flag: { in: ['LOW', 'HIGH', 'CRITICAL'] } },
      }),
      this.prisma.labSample.groupBy({ by: ['status'], where: inMonth, _count: { _all: true } }),
      this.prisma.labSample.groupBy({
        by: ['panelEn'],
        where: inMonth,
        _count: { _all: true },
        orderBy: { _count: { panelEn: 'desc' } },
        take: 5,
      }),
    ]);

    const tatMs = verified.reduce(
      (s, v) => s + (v.verifiedAt!.getTime() - v.collectedAt.getTime()),
      0,
    );
    return {
      totalSamplesThisMonth: total,
      avgTurnaroundHours: verified.length
        ? Number((tatMs / verified.length / 3_600_000).toFixed(1))
        : 0,
      abnormalRate: results ? Number(((abnormal / results) * 100).toFixed(1)) : 0,
      samplesByStatus: byStatus.map((g) => ({ status: g.status, count: g._count._all })),
      topPanels: panels.map((p) => ({ panelEn: p.panelEn, count: p._count._all })),
    };
  }
}
