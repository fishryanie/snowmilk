import { z } from "zod";
import { apiError, apiSuccess, errorMessage } from "@/lib/api-response";
import { DomainError } from "@/services/v2/errors";
import { isVietnamDateKey, vietnamDateKey } from "@/lib/vietnam-date";
import { createFixedExpense, listFixedExpenses, recordDueFixedExpenses } from "@/services/fixed-expense.service";

const fixedExpenseSchema = z.strictObject({
  description: z.string().trim().min(1).max(200),
  amount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  financeSourceId: z.string().min(1).max(64),
  firstDate: z.string().refine(isVietnamDateKey),
});

export async function GET() {
  try {
    await recordDueFixedExpenses();
    const response = apiSuccess(await listFixedExpenses());
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    return apiError(errorMessage(error), error instanceof DomainError ? error.status : 503);
  }
}

export async function POST(request: Request) {
  try {
    const parsed = fixedExpenseSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return apiError("Thông tin chi phí cố định không hợp lệ.", 422);
    if (parsed.data.firstDate < vietnamDateKey(new Date())) {
      return apiError("Ngày ghi đầu tiên phải từ hôm nay trở đi.", 422);
    }
    const schedule = await createFixedExpense(parsed.data);
    return apiSuccess(schedule, "Đã thêm chi phí cố định.", 201);
  } catch (error) {
    return apiError(errorMessage(error), error instanceof DomainError ? error.status : 503);
  }
}
