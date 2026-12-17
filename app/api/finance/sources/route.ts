import { z } from "zod";
import { apiError, apiSuccess } from "@/lib/api-response";
import { authErrorResponse } from "@/lib/auth/api";
import { canAccessPersonalExpenses, requireFinanceAccess } from "@/lib/auth/finance";
import { expenseScopes, financeDirections } from "@/lib/finance";
import {
  createFinanceSource, deleteExpenseGroup, listFinanceSources, renameExpenseGroup, setExpenseComparison,
} from "@/services/finance-source.service";
import { DomainError } from "@/services/v2/errors";

const schema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  direction: z.enum(financeDirections),
  scope: z.enum(expenseScopes),
});

const expenseGroupSchema = z.strictObject({
  expenseId: z.string().trim().min(1).max(64),
});
const updateSchema = z.union([
  expenseGroupSchema.extend({ name: schema.shape.name }),
  expenseGroupSchema.extend({ incomeId: z.string().trim().min(1).max(64).nullable() }),
]);

export async function PATCH(request: Request) {
  try {
    await requireFinanceAccess(request);
    const input = updateSchema.safeParse(await request.json().catch(() => null));
    if (!input.success) return apiError("Nhóm chi hoặc nguồn thu không hợp lệ.", 422);
    if ("name" in input.data) {
      return apiSuccess(await renameExpenseGroup(input.data.expenseId, input.data.name), "Đã đổi tên nhóm chi phí.");
    }
    const result = await setExpenseComparison(input.data.expenseId, input.data.incomeId);
    return apiSuccess(result, "Đã lưu nguồn thu đối chiếu.");
  } catch (error) {
    if (error instanceof DomainError) return apiError(error.message, error.status);
    return authErrorResponse(error) ?? apiError("Không cập nhật được nhóm chi phí.", 503);
  }
}

export async function DELETE(request: Request) {
  try {
    await requireFinanceAccess(request);
    const input = expenseGroupSchema.safeParse(await request.json().catch(() => null));
    if (!input.success) return apiError("Nhóm chi phí không hợp lệ.", 422);
    return apiSuccess(await deleteExpenseGroup(input.data.expenseId), "Đã xóa nhóm chi phí.");
  } catch (error) {
    if (error instanceof DomainError) return apiError(error.message, error.status);
    return authErrorResponse(error) ?? apiError("Không xóa được nhóm chi phí.", 503);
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
