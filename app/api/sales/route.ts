import { apiError, apiSuccess } from "@/lib/api-response";
import { connectMongo } from "@/lib/mongodb";
import { parseSalesHistoryQuery, salesHistoryPipeline, SalesHistoryQueryError, type DailyRevenue, type RevenueTotals } from "@/lib/sales-history";
import { dailySaleSchema, updateDailySaleSchema } from "@/lib/validators/sales";
import { vietnamDayBoundary } from "@/lib/vietnam-date";
import { Revenue, type RevenueDocument } from "@/models/Revenue";
import type { WithId } from "mongodb";
import { listFinanceSources, resolveFinanceSource } from "@/services/finance-source.service";
import { DomainError } from "@/services/v2/errors";

export async function GET(request: Request) {
  try {
    const query = parseSalesHistoryQuery(new URL(request.url).searchParams);
    await connectMongo();
    const [catalog, [{ rows, totals, daily }]] = await Promise.all([
      listFinanceSources(),
      Revenue.aggregate<{ rows: WithId<RevenueDocument>[]; totals: RevenueTotals[]; daily?: DailyRevenue[] }>(
        salesHistoryPipeline(query),
      ),
    ]);
    const sources = catalog.filter((source) => source.direction === "income");
    const history = rows.slice(0, query.limit);
    const last = history.at(-1);
    const response = apiSuccess({
      history, sources, daily,
      totals: totals[0] ?? { cashReceived: 0, bankTransferReceived: 0, count: 0 },
      nextCursor: rows.length > query.limit && last ? `${last.saleDate.toISOString()}|${last._id}` : null,
    });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    if (error instanceof SalesHistoryQueryError) return apiError(error.message, 400);
    return apiError("Không tải được thu nhập. Vui lòng thử lại.", 503);
  }
}

async function saveRevenue(request: Request, editing: boolean) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = editing
      ? updateDailySaleSchema.transform(data => ({ ...data, editing: true as const })).safeParse(body)
      : dailySaleSchema.transform(data => ({ ...data, editing: false as const })).safeParse(body);
    if (!parsed.success) return apiError("Dữ liệu thu nhập không hợp lệ.", 422, parsed.error.flatten());

    const input = parsed.data;
    const source = await resolveFinanceSource(input.financeSourceId, "income");
    const record = {
      saleDate: vietnamDayBoundary(input.saleDate),
      financeSourceId: source.id,
      financeScope: source.scope,
      cashReceived: input.cashReceived,
      bankTransferReceived: input.bankTransferReceived,
    };
    if (input.editing) {
      const saved = await Revenue.findOneAndUpdate(
        { _id: input.saleId, saleDate: new Date(input.originalSaleDate) },
        { $set: record },
        { returnDocument: "after", runValidators: true },
      ).lean();
      if (!saved) return apiError("Khoản thu đã thay đổi hoặc không còn tồn tại. Hãy tải lại danh sách.", 404);
      return apiSuccess(saved, "Đã cập nhật thu nhập.");
    }
    return apiSuccess(await Revenue.create(record), "Đã lưu thu nhập.", 201);
  } catch (error) {
    if (error instanceof DomainError) return apiError(error.message, error.status);
    return apiError("Không thể lưu thu nhập. Vui lòng thử lại.", 503);
  }
}

export function POST(request: Request) {
  return saveRevenue(request, false);
}

export function PATCH(request: Request) {
  return saveRevenue(request, true);
}
