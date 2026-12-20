import { PrismaService } from '../prisma/prisma.service';
import { include } from './queue.helpers';

export interface NewVisit {
  patientId: string;
  facilityId: string;
  doctorId: string | null;
  reasonEn: string;
  reasonAr: string;
  isEmergency?: boolean;
}

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

/**
 * Creates a queue visit with the facility's next ticket number for today ("A-12", emergencies
 * "E-12"). A transaction-scoped advisory lock per facility makes the numbering race-free; used by
 * walk-in registration and by appointment check-in alike.
 */
export function issueVisitTicket(prisma: PrismaService, v: NewVisit) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'visit-ticket:' + v.facilityId}))`;
    const today = await tx.visit.count({
      where: { facilityId: v.facilityId, arrivedAt: { gte: startOfToday() } },
    });
    return tx.visit.create({
      data: {
        patientId: v.patientId,
        facilityId: v.facilityId,
        doctorId: v.doctorId,
        reasonEn: v.reasonEn.trim(),
        reasonAr: v.reasonAr.trim(),
        isEmergency: v.isEmergency ?? false,
        ticketNo: `${v.isEmergency ? 'E' : 'A'}-${today + 1}`,
      },
      include,
    });
  });
}
