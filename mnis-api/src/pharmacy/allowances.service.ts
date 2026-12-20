import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { NotifType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators';
import { NotificationsService } from '../notifications/notifications.service';
import { FacilitiesService } from '../facilities/facilities.service';
import { DispenseAllowanceDto } from './dto/pharmacy.dto';
import { StockService } from './stock.service';

/**
 * Monthly chronic-medication quotas (UHIA). A quota belongs to the patient and can be used at any
 * pharmacy; the units come out of the dispensing pharmacy's own stock, in the same transaction.
 */
@Injectable()
export class AllowancesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly facilities: FacilitiesService,
    private readonly stock: StockService,
    private readonly notifs: NotificationsService,
  ) {}

  async forPatient(patientId: string) {
    const rows = await this.prisma.chronicAllowance.findMany({
      where: { patientId },
      orderBy: [{ periodYear: 'desc' }, { periodMonth: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });
    return rows.map((a) => ({
      ...a,
      remaining: Math.max(0, a.monthlyLimit - a.consumed),
      expired: a.resetAt <= new Date(),
      // Older field names the portal still reads.
      medicationEn: a.nameEn,
      medicationAr: a.nameAr,
      consumedThisMonth: a.consumed,
      resetDate: a.resetAt,
    }));
  }

  async dispense(dto: DispenseAllowanceDto, u: AuthUser) {
    const pharmacy = await this.facilities.requireOwn(u, ['PHARMACY']);
    const updated = await this.prisma.$transaction(async (tx) => {
      const allowance = await tx.chronicAllowance.findUnique({ where: { id: dto.allowanceId } });
      if (!allowance) throw new BadRequestException('ALLOWANCE_NOT_FOUND');
      if (allowance.resetAt <= new Date())
        throw new BadRequestException('ALLOWANCE_PERIOD_EXPIRED');
      if (allowance.consumed + dto.quantity > allowance.monthlyLimit) {
        throw new BadRequestException('ALLOWANCE_EXCEEDS_MONTHLY_LIMIT');
      }
      const claimed = await tx.chronicAllowance.updateMany({
        where: { id: allowance.id, consumed: allowance.consumed },
        data: { consumed: { increment: dto.quantity } },
      });
      if (claimed.count === 0) throw new ConflictException('ALLOWANCE_CONCURRENT_UPDATE');
      await this.stock.take(tx, pharmacy.id, dto.inventoryId, dto.quantity);
      return tx.chronicAllowance.findUniqueOrThrow({ where: { id: allowance.id } });
    });

    const citizen = await this.prisma.user.findUnique({
      where: { patientId: updated.patientId },
      select: { id: true },
    });
    if (citizen) {
      const remaining = Math.max(0, updated.monthlyLimit - updated.consumed);
      await this.notifs.sendToUser(
        citizen.id,
        NotifType.PRESCRIPTION_DISPENSED,
        'Chronic Medication Quota Dispensed',
        'تم صرف حصة من دوائك المزمن',
        `Dispensed ${dto.quantity} unit(s) of ${updated.nameEn} at ${pharmacy.nameEn}. Remaining this month: ${remaining}/${updated.monthlyLimit}.`,
        `تم صرف (${dto.quantity}) عبوة من دوائك المزمن (${updated.nameAr}) من ${pharmacy.nameAr}. المتبقي هذا الشهر: ${remaining} من ${updated.monthlyLimit}.`,
        { allowanceId: updated.id, remaining },
      );
    }
    return updated;
  }
}
