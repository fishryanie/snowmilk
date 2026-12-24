import { apiError, apiSuccess } from "@/lib/api-response";
import { addCashFlows, summarizeHousehold } from "@/lib/finance";
import { financeRangeSchema } from "@/lib/validators/finance";
import { vietnamDayBoundary } from "@/lib/vietnam-date";
import { Revenue } from "@/models/Revenue";
import { listFinanceEntries } from "@/services/finance.service";

export async function GET(request: Request) {
  const range = financeRangeSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!range.success) return apiError("Khoảng ngày thu chi không hợp lệ.", 422);

  try {
    const { from, to } = range.data;
    const entries = await listFinanceEntries(from, to);
    const totals = summarizeHousehold(entries.filter((entry) => {
      const date = entry.paidDate ?? entry.date;
      return date >= from && date <= to;
    }));
    const receipts = await Revenue.find({
      financeScope: "personal",
      saleDate: { $gte: vietnamDayBoundary(from), $lte: vietnamDayBoundary(to, true) },
    }).select("cashReceived bankTransferReceived").lean();
    const personal = addCashFlows(totals.personal, totals.family);
    personal.cashIn = receipts.reduce((sum, row) => sum + row.cashReceived + row.bankTransferReceived, 0);
    const response = apiSuccess({ personal });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch {
    return apiError("Không tải được thu chi cá nhân.", 503);
  }
}
