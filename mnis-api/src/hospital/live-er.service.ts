import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FirebaseAdminService } from '../firebase/firebase-admin.service';
import { ER_OPEN } from './hospital.constants';

/**
 * Publishes a hospital's live counters (free beds, ER waiting, ER critical) to Firestore so its
 * dashboards update in real time. Never blocks or fails the request that triggered it.
 */
@Injectable()
export class LiveErService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly firebase: FirebaseAdminService,
  ) {}

  publish(facilityId: string | null | undefined): void {
    if (!facilityId) return;
    void this.snapshot(facilityId).catch(() => undefined);
  }

  private async snapshot(facilityId: string) {
    const [facility, beds, er] = await Promise.all([
      this.prisma.facility.findUnique({ where: { id: facilityId }, select: { nameEn: true } }),
      this.prisma.bed.groupBy({ by: ['status'], where: { facilityId }, _count: { _all: true } }),
      this.prisma.erCase.findMany({
        where: { facilityId, status: { in: ER_OPEN } },
        select: { acuity: true },
      }),
    ]);
    const count = (s: string) => beds.find((b) => b.status === s)?._count._all ?? 0;
    await this.firebase.syncLiveErSummary(facility?.nameEn, {
      availableBeds: count('AVAILABLE'),
      occupiedBeds: count('OCCUPIED'),
      erWaiting: er.length,
      erCritical: er.filter((c) => c.acuity <= 2).length,
    });
  }
}
