import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { ClaimStatus, PharmacyClaim, Prisma } from '@prisma/client';
import { LIST_LIMIT } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators';
import { assertFacilityRecord, facilityWhere, myFacilityId } from '../facilities/facility-scope';
import { ClaimsQueryDto, CreateClaimDto, RunSettlementDto } from './dto/pharmacy.dto';

const money = (n: number) => Number(n.toFixed(2));

/** Builds the claim for a dispensed prescription from the prices recorded at dispensing. */
export function buildClaim(
  items: { quantity: number; unitPrice: number | null }[],
  coveragePct: number,
) {
  const totalAmount = money(items.reduce((s, i) => s + (i.unitPrice ?? 0) * i.quantity, 0));
  const insuranceAmount = money((totalAmount * coveragePct) / 100);
  return {
    totalAmount,
    coveragePct,
    insuranceAmount,
    patientBalance: money(totalAmount - insuranceAmount),
  };
}

const withLegacyNames = (c: PharmacyClaim) => ({
  ...c,
  totalAmountEgp: c.totalAmount,
  insuranceCoverEgp: c.insuranceAmount,
  patientCopayEgp: c.patientBalance,
});

/**
 * Insurance claims of a pharmacy and its monthly settlement. Claims are normally created
 * automatically when a prescription is dispensed; a pharmacist may create one manually with a
 * different coverage, only for a prescription their pharmacy dispensed.
 */
@Injectable()
export class ClaimsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateClaimDto, u: AuthUser) {
    const facilityId = myFacilityId(u);
    const rx = await this.prisma.prescription.findUnique({
      where: { id: dto.prescriptionId },
      include: { items: true },
    });
    if (!rx) throw new BadRequestException('RX_NOT_FOUND');
    if (rx.status !== 'DISPENSED') throw new BadRequestException('RX_NOT_DISPENSED');
    if (rx.pharmacyId && rx.pharmacyId !== facilityId)
      throw new BadRequestException('RX_ASSIGNED_TO_OTHER_PHARMACY');
    try {
      const claim = await this.prisma.pharmacyClaim.create({
        data: {
          prescriptionId: rx.id,
          patientId: rx.patientId,
          dispensedById: u.id,
          facilityId,
          status: ClaimStatus.PENDING,
          ...buildClaim(rx.items, dto.coveragePct),
        },
      });
      return withLegacyNames(claim);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('CLAIM_ALREADY_EXISTS');
      }
      throw e;
    }
  }

  async list(u: AuthUser, q: ClaimsQueryDto) {
    const rows = await this.prisma.pharmacyClaim.findMany({
      where: {
        ...facilityWhere(u),
        ...(q.status && { status: q.status }),
        ...(q.month &&
          q.year && {
            dispensedAt: {
              gte: new Date(q.year, q.month - 1, 1),
              lt: new Date(q.year, q.month, 1),
            },
          }),
      },
      include: {
        patient: { select: { mti: true, fullNameEn: true, fullNameAr: true } },
        prescription: { select: { id: true, code: true, diagnosisEn: true, diagnosisAr: true } },
      },
      orderBy: { dispensedAt: 'desc' },
      take: LIST_LIMIT,
    });
    return rows.map(withLegacyNames);
  }

  async submit(id: string, u: AuthUser) {
    assertFacilityRecord(
      await this.prisma.pharmacyClaim.findUnique({ where: { id } }),
      u,
      'CLAIM_NOT_FOUND',
    );
    const changed = await this.prisma.pharmacyClaim.updateMany({
      where: { id, status: ClaimStatus.PENDING },
      data: { status: ClaimStatus.SUBMITTED },
    });
    if (changed.count === 0) throw new BadRequestException('INVALID_STATE_TRANSITION');
    return withLegacyNames(await this.prisma.pharmacyClaim.findUniqueOrThrow({ where: { id } }));
  }

  // ---------- Settlements ----------
  async listSettlements(u: AuthUser) {
    const rows = await this.prisma.pharmacySettlement.findMany({
      where: facilityWhere(u),
      orderBy: [{ periodYear: 'desc' }, { periodMonth: 'desc' }],
      take: 120,
    });
    return rows.map((s) => ({
      ...s,
      year: s.periodYear,
      month: s.periodMonth,
      totalInsuranceEgp: s.totalAmount,
      settledAt: s.submittedAt,
    }));
  }

  /**
   * Settles this pharmacy's SUBMITTED claims of a month into one batch (one batch per pharmacy
   * and month; running it again adds claims submitted since). PENDING claims are not included:
   * a claim must be submitted first.
   */
  async runSettlement(dto: RunSettlementDto, u: AuthUser) {
    const facilityId = myFacilityId(u);
    const now = new Date();
    if (new Date(dto.year, dto.month - 1, 1) > now)
      throw new BadRequestException('SETTLEMENT_PERIOD_IN_FUTURE');
    const settlement = await this.prisma.$transaction(async (tx) => {
      const claims = await tx.pharmacyClaim.findMany({
        where: {
          facilityId,
          status: ClaimStatus.SUBMITTED,
          dispensedAt: {
            gte: new Date(dto.year, dto.month - 1, 1),
            lt: new Date(dto.year, dto.month, 1),
          },
        },
        select: { id: true, insuranceAmount: true },
      });
      if (claims.length === 0) throw new BadRequestException('NO_SUBMITTED_CLAIMS');
      const amount = money(claims.reduce((s, c) => s + c.insuranceAmount, 0));
      const batch = await tx.pharmacySettlement.upsert({
        where: {
          facilityId_periodYear_periodMonth: {
            facilityId,
            periodYear: dto.year,
            periodMonth: dto.month,
          },
        },
        create: {
          facilityId,
          periodYear: dto.year,
          periodMonth: dto.month,
          totalClaims: claims.length,
          totalAmount: amount,
          submittedById: u.id,
          submittedAt: now,
          status: ClaimStatus.SETTLED,
        },
        update: {
          totalClaims: { increment: claims.length },
          totalAmount: { increment: amount },
          submittedById: u.id,
          submittedAt: now,
          status: ClaimStatus.SETTLED,
        },
      });
      const moved = await tx.pharmacyClaim.updateMany({
        where: { id: { in: claims.map((c) => c.id) }, status: ClaimStatus.SUBMITTED },
        data: { status: ClaimStatus.SETTLED, settlementId: batch.id },
      });
      if (moved.count !== claims.length) throw new ConflictException('CLAIMS_CHANGED_RETRY');
      return batch;
    });
    return {
      ...settlement,
      year: settlement.periodYear,
      month: settlement.periodMonth,
      totalInsuranceEgp: settlement.totalAmount,
      settledAt: settlement.submittedAt,
    };
  }
}
