import { apiError, apiSuccess } from "@/lib/api-response";
import { recordDueFixedExpenses } from "@/services/fixed-expense.service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return apiError("Không có quyền chạy lịch chi phí cố định.", 401);
  }

  try {
    return apiSuccess({ created: await recordDueFixedExpenses() });
  } catch (error) {
    console.error("Không thể ghi chi phí cố định.", error);
    return apiError("Không thể ghi chi phí cố định.", 503);
  }
}
