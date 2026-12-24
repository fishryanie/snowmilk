import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import mongoose, { type Connection, type Model } from 'mongoose';
import type { WithId } from 'mongodb';
import { Revenue, type RevenueDocument } from '../models/Revenue';
import { migrateRevenue } from '../scripts/migrate-revenue';
import { parseSalesHistoryQuery, salesHistoryPipeline, type DailyRevenue, type RevenueTotals } from './sales-history';

const uri = process.env.DB_PERFORMANCE_TEST_MONGODB_URI;
describe.skipIf(!uri)('unified revenue (isolated MongoDB)', () => {
  let connection: Connection;
  let sales: Model<RevenueDocument>;
  const dbName = `snowmilk_sales_test_${crypto.randomUUID().replaceAll('-', '')}`;
  const row = {
    saleDate: new Date('2026-10-01T17:00:00Z'), cashReceived: 123_000, bankTransferReceived: 456_000,
    financeSourceId: 'milk-shop', financeScope: 'business' as const,
  };
  beforeAll(async () => {
    if (!uri?.startsWith('mongodb://127.0.0.1:27030/')) throw new Error('Only the isolated local test DB is allowed.');
    connection = await mongoose.createConnection(uri, { dbName }).asPromise();
    sales = connection.model<RevenueDocument>('RevenueTest', Revenue.schema, 'revenueentries');
    await sales.init();
  });
  beforeEach(async () => { await sales.deleteMany({}); });
  afterAll(async () => { if (connection) { await connection.dropDatabase(); await connection.close(); } });

  test('migration verifies original amounts, preserves IDs and does not replay changed records', async () => {
    const db = connection.db!;
    const milk = await db.collection('sales').insertOne({ ...row });
    const salary = await db.collection('revenues').insertOne({
      financeScope: 'personal', revenueDate: row.saleDate, description: 'Lương Eboost', amount: 500,
    });
    expect(await migrateRevenue(db, 'transfer')).toMatchObject({ pending: 2 });
    expect(await sales.countDocuments()).toBe(0);
    expect(await migrateRevenue(db, 'transfer', true)).toMatchObject({ verified: 2 });
    expect(await sales.findById(milk.insertedId).lean()).toMatchObject(row);
    expect(await sales.findById(salary.insertedId).lean()).toMatchObject({
      financeScope: 'personal', financeSourceId: 'eboost-salary', cashReceived: 0, bankTransferReceived: 500,
    });
    await sales.updateOne({ _id: salary.insertedId }, { $set: { cashReceived: 100, bankTransferReceived: 400 } });
    expect(await migrateRevenue(db, 'transfer', true)).toMatchObject({ pending: 0 });
    expect(await sales.findById(salary.insertedId).lean()).toMatchObject({ cashReceived: 100, bankTransferReceived: 400 });
  });

  test('editing one receipt leaves other receipts on the same day intact', async () => {
    const [first, second] = await Promise.all([sales.create(row), sales.create(row)]);
    await sales.updateOne({ _id: first._id }, { $set: { financeSourceId: 'afternoon-rent', cashReceived: 99 } });
    expect(await sales.countDocuments()).toBe(2);
    expect(await sales.findById(second._id).lean()).toMatchObject(row);
  });

  async function read(params: URLSearchParams) {
    const query = parseSalesHistoryQuery(params);
    const [result] = await sales.aggregate<{ rows: WithId<RevenueDocument>[]; totals: RevenueTotals[]; daily?: DailyRevenue[] }>(
      salesHistoryPipeline(query),
    );
    return result;
  }

  test('applies inclusive Vietnam dates, and source filters to both rows and totals', async () => {
    await sales.insertMany([
      row,
      { ...row, saleDate: new Date('2026-10-02T16:59:59.999Z'), cashReceived: 900, bankTransferReceived: 100 },
      { ...row, saleDate: new Date('2026-10-02T17:00:00Z') },
      { ...row, saleDate: new Date('2026-10-01T16:59:59.999Z') },
      { ...row, financeSourceId: 'afternoon-rent' },
      { ...row, financeSourceId: 'eboost-salary', financeScope: 'personal' },
    ]);
    const params = new URLSearchParams('from=2026-10-02&to=2026-10-02');
    expect((await read(params)).totals[0].count).toBe(4);
    params.set('financeSourceId', 'milk-shop');
    const filtered = await read(params);
    expect(filtered.rows).toHaveLength(2);
    expect(filtered.daily).toEqual([
      { date: '2026-10-02', cashReceived: 123_900, bankTransferReceived: 456_100, total: 580_000 },
    ]);
    expect(filtered.totals).toEqual([{ count: 2, cashReceived: 123900, bankTransferReceived: 456100 }]);
    params.set('financeSourceId', 'eboost-salary');
    expect((await read(params)).totals[0].count).toBe(1);
  });

  test('pages across repeated dates without skipping receipts or reducing totals', async () => {
    await sales.insertMany(Array.from({ length: 85 }, (_, i) => ({
      ...row, saleDate: new Date(row.saleDate.getTime() - Math.floor(i / 60) * 86400000),
    })));
    const params = new URLSearchParams('limit=50&financeSourceId=milk-shop&from=2026-10-01&to=2026-10-31');
    const { rows, totals, daily } = await read(params);
    expect(daily?.sort((a, b) => a.date.localeCompare(b.date))).toEqual([
      { date: '2026-10-01', cashReceived: 25 * 123_000, bankTransferReceived: 25 * 456_000, total: 25 * 579_000 },
      { date: '2026-10-02', cashReceived: 60 * 123_000, bankTransferReceived: 60 * 456_000, total: 60 * 579_000 },
    ]);
    expect(rows).toHaveLength(51);
    expect(totals).toEqual([{ count: 85, cashReceived: row.cashReceived * 85, bankTransferReceived: row.bankTransferReceived * 85 }]);
    const first = rows.slice(0, 50);
    const last = first.at(-1)!;
    params.set('cursor', `${last.saleDate.toISOString()}|${last._id}`);
    const { rows: next, totals: nextTotals } = await read(params);
    expect(nextTotals).toEqual(totals);
    expect(next).toHaveLength(35);
    expect(new Set([...first, ...next].map(record => String(record._id))).size).toBe(85);
    const plan = await connection.db!.collection('revenueentries')
      .aggregate(salesHistoryPipeline(parseSalesHistoryQuery(params))).explain('executionStats');
    expect(JSON.stringify(plan.stages[0].$cursor.queryPlanner.winningPlan)).not.toContain('"stage":"SORT"');
  });
});
