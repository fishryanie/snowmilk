import { apiError, apiSuccess, errorMessage } from "@/lib/api-response";
import { authErrorResponse } from "@/lib/auth/api";
import { requireFinanceAccess } from "@/lib/auth/finance";
import { stopFixedExpense } from "@/services/fixed-expense.service";

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireFinanceAccess(request);
    const { id } = await params;
    if (!/^[a-f\d]{24}$/i.test(id)) return apiError("Mã khoản cố định không hợp lệ.", 422);
    const schedule = await stopFixedExpense(id);
    if (!schedule) return apiError("Khoản cố định đã dừng hoặc không tồn tại.", 404);
    return apiSuccess({ id }, "Đã dừng ghi chi phí cố định.");
  } catch (error) {
    return authErrorResponse(error) ?? apiError(errorMessage(error), 503);
  }
}
