import { apiError, apiSuccess, errorMessage } from "@/lib/api-response";
import { DomainError } from "@/services/v2/errors";
import { authErrorResponse } from "@/lib/auth/api";
import { requireFinanceAccess } from "@/lib/auth/finance";
import { financeEntryIdSchema, updateFinanceEntrySchema } from "@/lib/validators/finance";
import { deleteFinanceEntry, updateFinanceEntry } from "@/services/finance.service";

type TransactionContext = { params: Promise<{ id: string }> };

export async function PUT(request: Request, context: TransactionContext) {
  const { id } = await context.params;
  if (!financeEntryIdSchema.safeParse(id).success) return apiError("Mã giao dịch không hợp lệ.", 422);
  const entry = updateFinanceEntrySchema.safeParse(await request.json().catch(() => null));
  if (!entry.success) {
    const message = entry.error.issues.find((issue) => issue.path.length === 0)?.message;
    return apiError(message ?? "Thông tin giao dịch không hợp lệ.", 422);
  }

  try {
    await requireFinanceAccess(request);
    if (!await updateFinanceEntry(id, entry.data)) return apiError("Không tìm thấy giao dịch.", 404);
    return apiSuccess({ id }, "Đã cập nhật giao dịch.");
  } catch (error) {
    return authErrorResponse(error) ?? apiError(errorMessage(error), error instanceof DomainError ? error.status : 503);
  }
}

export async function DELETE(request: Request, context: TransactionContext) {
  const { id } = await context.params;
  if (!financeEntryIdSchema.safeParse(id).success) return apiError("Mã giao dịch không hợp lệ.", 422);

  try {
    await requireFinanceAccess(request);
    if (!await deleteFinanceEntry(id)) return apiError("Không tìm thấy giao dịch.", 404);
    return apiSuccess({ id }, "Đã xóa giao dịch.");
  } catch (error) {
    return authErrorResponse(error) ?? apiError(errorMessage(error), error instanceof DomainError ? error.status : 503);
  }
}
