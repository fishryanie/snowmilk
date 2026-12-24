import { apiError, apiSuccess } from "@/lib/api-response";
import { financeMonthSchema } from "@/lib/validators/finance";
import { expenseInput, expenseUpdate, readExpenseMonth, saveExpense } from "@/services/expense-list.service";
import { DomainError } from "@/services/v2/errors";

export async function GET(request: Request) {
  const month = financeMonthSchema.safeParse(new URL(request.url).searchParams.get("month"));
  if (!month.success) return apiError("Tháng không hợp lệ.", 422);
  try {
    const response = apiSuccess(await readExpenseMonth(month.data));
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch {
    return apiError("Không tải được chi phí.", 503);
  }
}

async function save(request: Request, editing: boolean) {
  const body = await request.json().catch(() => null);
  const parsed = editing ? expenseUpdate.safeParse(body) : expenseInput.safeParse(body);
  if (!parsed.success) return apiError("Thông tin chi phí không hợp lệ.", 422);
  try {
    const id = await saveExpense(parsed.data);
    return apiSuccess({ id }, editing ? "Đã cập nhật chi phí." : "Đã thêm chi phí.", editing ? 200 : 201);
  } catch (error) {
    if (error instanceof DomainError) return apiError(error.message, error.status);
    return apiError("Không thể lưu chi phí.", 503);
  }
}

export function POST(request: Request) {
  return save(request, false);
}

export function PATCH(request: Request) {
  return save(request, true);
}
