import { apiError, apiSuccess, errorMessage } from "@/lib/api-response";
import { authErrorResponse } from "@/lib/auth/api";
import { requireFinanceAccess } from "@/lib/auth/finance";
import { financeBudgetSchema, financeFundMovementSchema, financeMonthSchema } from "@/lib/validators/finance";
import { getFinanceMonth, recordFundMovement, saveFinanceBudget } from "@/services/finance.service";
import { DomainError } from "@/services/v2/errors";

export async function GET(request: Request) {
  const month = financeMonthSchema.safeParse(new URL(request.url).searchParams.get("month"));
  if (!month.success) return apiError("Tháng báo cáo không hợp lệ.", 422);

  try {
    const access = await requireFinanceAccess(request);
    const response = apiSuccess(await getFinanceMonth(month.data, access?.organizationId));
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    return authErrorResponse(error) ?? apiError(errorMessage(error), 503);
  }
}

export async function PUT(request: Request) {
  const budget = financeBudgetSchema.safeParse(await request.json().catch(() => null));
  if (!budget.success) return apiError("Hạn mức chi không hợp lệ.", 422);

  try {
    await requireFinanceAccess(request);
    await saveFinanceBudget(budget.data);
    return apiSuccess(budget.data, "Đã lưu hạn mức chi.");
  } catch (error) {
    return authErrorResponse(error) ?? apiError(errorMessage(error), 503);
  }
}

export async function POST(request: Request) {
  const movement = financeFundMovementSchema.safeParse(await request.json().catch(() => null));
  if (!movement.success) {
    return apiError("Thông tin giao dịch quỹ không hợp lệ.", 422);
  }

  try {
    await requireFinanceAccess(request);
    await recordFundMovement(movement.data);
    return apiSuccess({ id: movement.data.id }, "Đã ghi giao dịch quỹ.", 201);
  } catch (error) {
    return authErrorResponse(error) ?? apiError(errorMessage(error), error instanceof DomainError ? error.status : 503);
  }
}
