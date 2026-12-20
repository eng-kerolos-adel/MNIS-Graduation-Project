import { BadRequestException } from '@nestjs/common';
import { buildClaim } from '../../src/pharmacy/claims.service';
import { StockService, matchScore, normalizeDrugName } from '../../src/pharmacy/stock.service';

describe('Pharmacy stock', () => {
  const line = (over: Record<string, unknown> = {}) => ({
    id: 'inv-1',
    facilityId: 'pharm-a',
    quantity: 10,
    unitCost: 12.5,
    expiryDate: null,
    ...over,
  });

  function tx(row: Record<string, unknown> | null, updated = 1) {
    return {
      drugInventory: {
        findUnique: jest.fn().mockResolvedValue(row),
        updateMany: jest.fn().mockResolvedValue({ count: updated }),
      },
    };
  }

  it('takes units from its own pharmacy and returns the unit price', async () => {
    const t = tx(line());
    const res = await new StockService({} as never).take(t as never, 'pharm-a', 'inv-1', 3);
    expect(res.unitPrice).toBe(12.5);
    expect(t.drugInventory.updateMany).toHaveBeenCalledWith({
      where: { id: 'inv-1', quantity: { gte: 3 } },
      data: { quantity: { decrement: 3 } },
    });
  });

  it("refuses another pharmacy's stock, expired stock and too few units", async () => {
    const svc = new StockService({} as never);
    await expect(
      svc.take(tx(line({ facilityId: 'pharm-b' })) as never, 'pharm-a', 'inv-1', 1),
    ).rejects.toThrow('STOCK_LINE_NOT_FOUND');
    await expect(
      svc.take(
        tx(line({ expiryDate: new Date(Date.now() - 1000) })) as never,
        'pharm-a',
        'inv-1',
        1,
      ),
    ).rejects.toThrow('STOCK_LINE_EXPIRED');
    await expect(svc.take(tx(line(), 0) as never, 'pharm-a', 'inv-1', 99)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('matches drug names across spelling variants', () => {
    expect(normalizeDrugName('أموكسيسيلين 500mg')).toBe('اموكسيسيلين 500mg');
    expect(matchScore('Amoxicillin 500mg', 'AMOXICILLIN 500MG Capsules')).toBe(1);
    expect(matchScore('Amoxicillin 500mg', 'Paracetamol 500mg')).toBe(0.5);
    expect(matchScore('Amoxicillin', 'Paracetamol')).toBe(0);
  });

  it('builds the insurance claim from the recorded prices', () => {
    expect(
      buildClaim(
        [
          { quantity: 2, unitPrice: 10 },
          { quantity: 1, unitPrice: 5.5 },
        ],
        80,
      ),
    ).toEqual({
      totalAmount: 25.5,
      coveragePct: 80,
      insuranceAmount: 20.4,
      patientBalance: 5.1,
    });
    expect(buildClaim([{ quantity: 3, unitPrice: 10 }], 0).patientBalance).toBe(30);
  });
});
