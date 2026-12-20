import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/** Folds case, Arabic letter variants and punctuation so drug names can be compared. */
export function normalizeDrugName(text: string): string {
  return text
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Share of the prescribed name's words found in the stock line's name (0..1). */
export function matchScore(prescribed: string, stock: string): number {
  const want = normalizeDrugName(prescribed)
    .split(' ')
    .filter((w) => w.length >= 2);
  if (!want.length) return 0;
  const have = new Set(normalizeDrugName(stock).split(' '));
  return want.filter((w) => have.has(w)).length / want.length;
}

/**
 * A pharmacy's stock. Units leave stock only through `take()`, inside the same transaction as
 * the dispensing it belongs to, so stock and dispensing records can never disagree.
 */
@Injectable()
export class StockService {
  constructor(private readonly prisma: PrismaService) {}

  /** Usable stock lines of a pharmacy that look like the prescribed drug, best match first. */
  async suggest(facilityId: string, nameEn: string, nameAr: string, needed: number) {
    const lines = await this.prisma.drugInventory.findMany({
      where: {
        facilityId,
        quantity: { gt: 0 },
        OR: [{ expiryDate: null }, { expiryDate: { gt: new Date() } }],
      },
      take: 500,
    });
    return lines
      .map((l) => ({
        ...l,
        score: Math.max(matchScore(nameEn, l.nameEn), matchScore(nameAr, l.nameAr)),
        enough: l.quantity >= needed,
      }))
      .filter((l) => l.score > 0)
      .sort((a, b) => b.score - a.score || Number(b.enough) - Number(a.enough))
      .slice(0, 8);
  }

  /**
   * Takes `quantity` units from a stock line of `facilityId`. Throws when the line is not this
   * pharmacy's, is expired, or has too few units. Returns the line's unit price.
   */
  async take(
    tx: Prisma.TransactionClient,
    facilityId: string,
    inventoryId: string,
    quantity: number,
  ) {
    const line = await tx.drugInventory.findUnique({ where: { id: inventoryId } });
    if (!line || line.facilityId !== facilityId)
      throw new BadRequestException('STOCK_LINE_NOT_FOUND');
    if (line.expiryDate && line.expiryDate <= new Date())
      throw new BadRequestException('STOCK_LINE_EXPIRED');
    const taken = await tx.drugInventory.updateMany({
      where: { id: inventoryId, quantity: { gte: quantity } },
      data: { quantity: { decrement: quantity } },
    });
    if (taken.count === 0) throw new BadRequestException('INSUFFICIENT_STOCK');
    return { unitPrice: line.unitCost ?? 0, line };
  }
}
