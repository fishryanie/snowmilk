import { describe, expect, test } from 'bun:test';
import { dailySaleSchema, updateDailySaleSchema } from './sales';

const sale = { financeSourceId: 'milk-shop', saleDate: '2026-08-08', cashReceived: 700_000, bankTransferReceived: 500_000 };

describe('revenue validation', () => {
  test('requires a type, date and two amounts, including a day with zero takings', () => {
    expect(dailySaleSchema.parse(sale)).toEqual(sale);
    for (const financeSourceId of [undefined, '', '  ', 'x'.repeat(65)]) {
      expect(dailySaleSchema.safeParse({ ...sale, financeSourceId }).success).toBe(false);
    }
    expect(dailySaleSchema.safeParse({ ...sale, overwrite: true }).success).toBe(false);
    expect(dailySaleSchema.safeParse({ ...sale, cashReceived: 0, bankTransferReceived: 0 }).success).toBe(true);
  });
  test('rejects missing, negative, fractional, nonnumeric and excessive amounts', () => {
    for (const value of [undefined, null, '', '1000', -1, 0.5, NaN, Infinity, 1_000_000_000_001]) {
      for (const key of ['cashReceived', 'bankTransferReceived']) {
        expect(dailySaleSchema.safeParse({ ...sale, [key]: value }).success).toBe(false);
      }
    }
  });
  test('rejects invalid dates and every removed field', () => {
    expect(dailySaleSchema.safeParse({ ...sale, saleDate: '2026-02-30' }).success).toBe(false);
    for (const key of ['freshMilkBottleCount', 'productQuantities', 'note', 'netRevenue', 'totalVariableCost', 'estimatedProfit']) {
      expect(dailySaleSchema.safeParse({ ...sale, [key]: 1 }).success).toBe(false);
    }
  });
  test('requires the existing record and its original timestamp when changing the date', () => {
    const update = {
      ...sale,
      saleId: '507f1f77bcf86cd799439011',
      originalSaleDate: '2026-08-06T17:00:00.000Z',
    };
    expect(updateDailySaleSchema.parse(update)).toEqual(update);
    expect(updateDailySaleSchema.safeParse(sale).success).toBe(false);
    expect(updateDailySaleSchema.safeParse({ ...update, originalSaleDate: '2026-08-07' }).success).toBe(false);
    expect(updateDailySaleSchema.safeParse({ ...update, overwrite: true }).success).toBe(false);
  });
});
