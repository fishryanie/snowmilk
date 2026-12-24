import { describe, expect, test } from 'bun:test';
import { ObjectId } from 'mongodb';
import { parseSalesHistoryQuery } from './sales-history';

const query = (value: string) => parseSalesHistoryQuery(new URLSearchParams(value));

describe('compact sales history', () => {
  test('loads 50 rows by default without filtering by a removed mode', () => {
    expect(query('')).toEqual({ filter: {}, limit: 50 });
  });
  test('bounds both ends of a Vietnam day before limiting history', () => {
    expect(query('from=2026-10-07&to=2026-10-13&limit=50')).toEqual({
      filter: { saleDate: {
        $gte: new Date('2026-10-06T17:00:00.000Z'),
        $lte: new Date('2026-10-13T16:59:59.999Z'),
      } }, limit: 50,
    });
  });
  test('keeps the cursor separate from the date and type filters used by totals', () => {
    const { filter, after } = query('from=2026-10-01&financeSourceId=milk-shop&cursor=2026-10-07T17%3A00%3A00.000Z%7C507f1f77bcf86cd799439011');
    expect(filter).toEqual({
      saleDate: { $gte: new Date('2026-09-30T17:00:00Z') },
      financeSourceId: 'milk-shop',
    });
    expect(after).toEqual({
      $or: [
        { saleDate: { $lt: new Date('2026-10-07T17:00:00Z') } },
        { saleDate: new Date('2026-10-07T17:00:00Z'), _id: { $lt: new ObjectId('507f1f77bcf86cd799439011') } },
      ],
    });
  });
  test('rejects empty and oversized category IDs', () => {
    expect(() => query('financeSourceId=%20')).toThrow();
    expect(() => query('financeSourceId=' + 'x'.repeat(65))).toThrow();
  });
  test('rejects invalid ranges, limits and cursors', () => {
    for (const input of ['from=2026-02-30', 'to=2026-13-01', 'from=', 'from=2026-10-14&to=2026-10-13', 'limit=0', 'limit=251', 'limit=1.5', 'limit=', 'cursor=bad', 'cursor=2026-10-07T17:00:00.000Z|bad', 'cursor=2026-10-08', 'cursor='])
      expect(() => query(input)).toThrow();
  });
});
