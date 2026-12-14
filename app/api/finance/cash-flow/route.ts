import { apiError, apiSuccess } from "@/lib/api-response";
import { canAccessPersonalExpenses } from "@/lib/auth/finance";
import { personalCashFlowPipeline } from "@/lib/dashboard-queries";
import type { CashFlow } from "@/lib/finance";
import { connectMongo } from "@/lib/mongodb";
import { financeRangeSchema } from "@/lib/validators/finance";
import { vietnamDayBoundary } from "@/lib/vietnam-date";
import { Expense } from "@/models/Expense";

export async function GET(request: Request) {
  const range = financeRangeSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!range.success) return apiError("Khoảng ngày thu chi không hợp lệ.", 422);

  try {
    let personal: CashFlow | null = null;
    if (await canAccessPersonalExpenses(request)) {
      await connectMongo();
      const { from, to } = range.data;
      const [cashFlow] = await Expense.aggregate<CashFlow>(
        personalCashFlowPipeline({
          $gte: vietnamDayBoundary(from),
          $lte: vietnamDayBoundary(to, true),
        }),
      );
      personal = cashFlow ?? { cashIn: 0, cashOut: 0 };
    }
    const response = apiSuccess({ personal });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch {
    return apiError("Không tải được thu chi cá nhân.", 503);
  }
}
