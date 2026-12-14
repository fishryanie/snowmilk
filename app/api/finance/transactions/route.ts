import { apiError, apiSuccess, errorMessage } from "@/lib/api-response";
import { DomainError } from "@/services/v2/errors";
import { authErrorResponse } from "@/lib/auth/api";
import { requireFinanceAccess } from "@/lib/auth/finance";
import { createFinanceEntrySchema, financeRangeSchema } from "@/lib/validators/finance";
import { createFinanceEntry, listFinanceEntries } from "@/services/finance.service";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const range = financeRangeSchema.safeParse(Object.fromEntries(searchParams));
  if (!range.success) return apiError("Khoảng ngày thu chi không hợp lệ.", 422);

  try {
    await requireFinanceAccess(request);
    const response = apiSuccess(await listFinanceEntries(range.data.from, range.data.to));
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    return authErrorResponse(error) ?? apiError(errorMessage(error), error instanceof DomainError ? error.status : 503);
  }
}

export async function POST(request: Request) {
  const entry = createFinanceEntrySchema.safeParse(await request.json().catch(() => null));
  if (!entry.success) return apiError("Thông tin giao dịch không hợp lệ.", 422);

  try {
    await requireFinanceAccess(request);
    const id = await createFinanceEntry(entry.data);
    return apiSuccess({ id }, "Đã thêm giao dịch.", 201);
  } catch (error) {
    return authErrorResponse(error) ?? apiError(errorMessage(error), error instanceof DomainError ? error.status : 503);
  }
}
