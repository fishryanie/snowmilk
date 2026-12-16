import { z } from "zod";
import { apiError, apiSuccess } from "@/lib/api-response";
import { authErrorResponse } from "@/lib/auth/api";
import { canAccessPersonalExpenses, requireFinanceAccess } from "@/lib/auth/finance";
import { expenseScopes, financeDirections } from "@/lib/finance";
import { createFinanceSource, listFinanceSources, setExpenseComparison } from "@/services/finance-source.service";
import { DomainError } from "@/services/v2/errors";

const schema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  direction: z.enum(financeDirections),
  scope: z.enum(expenseScopes),
});

const comparisonSchema = z.strictObject({
  expenseId: z.string().trim().min(1).max(64),
  incomeId: z.string().trim().min(1).max(64).nullable(),
});

export async function PATCH(request: Request) {
  try {
    await requireFinanceAccess(request);
    const input = comparisonSchema.safeParse(await request.json().catch(() => null));
    if (!input.success) return apiError("Nhóm chi hoặc nguồn thu không hợp lệ.", 422);
    const result = await setExpenseComparison(input.data.expenseId, input.data.incomeId);
    return apiSuccess(result, "Đã lưu nguồn thu đối chiếu.");
  } catch (error) {
    if (error instanceof DomainError) return apiError(error.message, error.status);
    return authErrorResponse(error) ?? apiError("Không lưu được nguồn thu đối chiếu.", 503);
  }
}

export async function GET(request: Request) {
  try {
    const canManage = await canAccessPersonalExpenses(request);
    const response = apiSuccess({ sources: await listFinanceSources(canManage), canManage });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch {
    return apiError("Không tải được danh sách nguồn thu chi.", 503);
  }
}

export async function POST(request: Request) {
  try {
    await requireFinanceAccess(request);
    const input = schema.safeParse(await request.json().catch(() => null));
    if (!input.success) return apiError("Thông tin nguồn thu chi không hợp lệ.", 422);
    return apiSuccess(await createFinanceSource(input.data), "Đã thêm nguồn.", 201);
  } catch (error) {
    if (error instanceof DomainError) return apiError(error.message, error.status);
    return authErrorResponse(error) ?? apiError("Không tạo được nguồn thu chi.", 503);
  }
}
