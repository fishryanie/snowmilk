import { ObjectId } from 'mongodb';
import type { PipelineStage } from 'mongoose';
import { isVietnamDateKey, vietnamDayBoundary } from './vietnam-date';

export class SalesHistoryQueryError extends Error {}

export function parseSalesHistoryQuery(params: URLSearchParams) {
  const from = params.get('from');
  const to = params.get('to');
  const financeSourceId = params.get('financeSourceId')?.trim();
  if (financeSourceId !== undefined && (!financeSourceId || financeSourceId.length > 64))
    throw new SalesHistoryQueryError('Phân loại thu nhập không hợp lệ.');
  const cursor = params.get('cursor');
  const limit = Number(params.get('limit') ?? 50);
  if ((from !== null && !isVietnamDateKey(from)) || (to !== null && !isVietnamDateKey(to)))
    throw new SalesHistoryQueryError('Khoảng ngày thu nhập không hợp lệ.');
  if (from && to && from > to) throw new SalesHistoryQueryError('Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.');
  if (!Number.isInteger(limit) || limit < 1 || limit > 250)
    throw new SalesHistoryQueryError('Giới hạn lịch sử phải từ 1 đến 250.');

  const dateFilter: Record<string, Date> = {
    ...(from ? { $gte: vietnamDayBoundary(from) } : {}),
    ...(to ? { $lte: vietnamDayBoundary(to, true) } : {}),
  };
  const filter = {
    ...(Object.keys(dateFilter).length ? { saleDate: dateFilter } : {}),
    ...(financeSourceId ? { financeSourceId } : {}),
  };
  if (cursor !== null) {
    const [date, id, ...extra] = cursor.split('|');
    const timestamp = new Date(date);
    if (Number.isNaN(timestamp.valueOf()) || timestamp.toISOString() !== date || !/^[a-f0-9]{24}$/i.test(id ?? "") || extra.length)
      throw new SalesHistoryQueryError('Vị trí lịch sử không hợp lệ.');
    return {
      filter,
      after: { $or: [
        { saleDate: { $lt: timestamp } },
        { saleDate: timestamp, _id: { $lt: new ObjectId(id) } },
      ] },
      limit,
    };
  }
  return { filter, limit };
}

export type RevenueTotals = { cashReceived: number; bankTransferReceived: number; count: number };
export type DailyRevenue = { date: string; total: number; cashReceived: number; bankTransferReceived: number };

export function salesHistoryPipeline(
  { filter, after, limit }: ReturnType<typeof parseSalesHistoryQuery>,
): PipelineStage[] {
  const { $gte: start, $lte: end } = filter.saleDate ?? {};
  // Only group bounded calendar queries. A cursor affects the list, never the daily sums.
  const includeDays = start && end && end.getTime() - start.getTime() < 31 * 86_400_000;
  return [
    { $match: filter },
    { $sort: { saleDate: -1, _id: -1 } },
    { $facet: {
      rows: [...(after ? [{ $match: after }] : []), { $limit: limit + 1 }],
      ...(includeDays ? { daily: [
        { $group: {
          _id: { $dateToString: { date: '$saleDate', format: '%Y-%m-%d', timezone: 'Asia/Ho_Chi_Minh' } },
          cashReceived: { $sum: '$cashReceived' },
          bankTransferReceived: { $sum: '$bankTransferReceived' },
        } },
        { $project: {
          _id: 0, date: '$_id', cashReceived: 1, bankTransferReceived: 1,
          total: { $add: ['$cashReceived', '$bankTransferReceived'] },
        } },
      ] } : {}),
      totals: [{ $group: {
        _id: null,
        cashReceived: { $sum: '$cashReceived' },
        bankTransferReceived: { $sum: '$bankTransferReceived' },
        count: { $sum: 1 },
      } }, { $project: { _id: 0 } }],
    } },
  ];
}
