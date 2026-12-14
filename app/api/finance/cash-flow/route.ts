import { apiError, apiSuccess } from "@/lib/api-response";
import { canAccessPersonalExpenses } from "@/lib/auth/finance";
import { addCashFlows, summarizeHousehold, type CashFlow } from "@/lib/finance";
import { financeRangeSchema } from "@/lib/validators/finance";
import { listFinanceEntries } from "@/services/finance.service";

export async function GET(request: Request) {
  const range = financeRangeSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!range.success) return apiError("Khoảng ngày thu chi không hợp lệ.", 422);

  try {
    let personal: CashFlow | null = null;
    if (await canAccessPersonalExpenses(request)) {
      const { from, to } = range.data;
      const entries = await listFinanceEntries(from, to);
      const totals = summarizeHousehold(entries.filter((entry) => {
        const date = entry.paidDate ?? entry.date;
        return date >= from && date <= to;
      }));
      personal = addCashFlows(totals.personal, totals.family);
    }
    const response = apiSuccess({ personal });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch {
    return apiError("Không tải được thu chi cá nhân.", 503);
  }
}
