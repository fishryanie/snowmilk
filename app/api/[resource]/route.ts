import { apiError, apiSuccess, errorMessage } from "@/lib/api-response";
import { classifyExpense } from "@/services/finance-source.service";
import { DomainError } from "@/services/v2/errors";
import { authErrorResponse } from "@/lib/auth/api";
import { canAccessPersonalExpenses, requireFinanceAccess } from "@/lib/auth/finance";
import {
  isResourceName,
  resourceSchemas,
} from "@/lib/validators/resources";
import {
  createResource,
  listResources,
} from "@/services/resource.service";
import { recordDueFixedExpenses } from "@/services/fixed-expense.service";
import { isVietnamDateKey } from "@/lib/vietnam-date";

export async function GET(
  request: Request,
  context: { params: Promise<{ resource: string }> },
) {
  const { resource } = await context.params;
  if (!isResourceName(resource)) return apiError("Tài nguyên không tồn tại", 404);

  try {
    const url = new URL(request.url);
    const from = resource === "purchases"
      ? url.searchParams.get("from") ?? undefined
      : undefined;
    const to = resource === "purchases"
      ? url.searchParams.get("to") ?? undefined
      : undefined;
    if (
      (from !== undefined && !isVietnamDateKey(from)) ||
      (to !== undefined && !isVietnamDateKey(to)) ||
      (from !== undefined && to !== undefined && from > to)
    ) {
      return apiError("Khoảng ngày nhập hàng không hợp lệ", 422);
    }
    const view = url.searchParams.get("view");
    const expenseLog = resource === "expenses" && view === "log";
    const includePersonalExpenses = expenseLog && await canAccessPersonalExpenses(request);
    if (includePersonalExpenses) await recordDueFixedExpenses();
    const data = await listResources(resource, {
      query: url.searchParams.get("q") ?? undefined,
      limit: Number(url.searchParams.get("limit") ?? 250),
      from,
      to,
      includePersonalExpenses,
      expenseLog,
      financeSourceId: url.searchParams.get("source") ?? undefined,
    });
    const response = apiSuccess(data);
    if (expenseLog) response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    return apiError(errorMessage(error), 503);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ resource: string }> },
) {
  const { resource } = await context.params;
  if (!isResourceName(resource)) return apiError("Tài nguyên không tồn tại", 404);
  if (resource === "divestments") {
    return apiError(
      "Khoản thu hồi vốn phải được tạo bằng cách chọn dữ liệu mua trong lịch sử.",
      405,
    );
  }

  try {
    const parsed = resourceSchemas[resource].safeParse(await request.json());
    if (!parsed.success) {
      return apiError("Dữ liệu không hợp lệ", 422, parsed.error.flatten());
    }
    const payload = resource === "expenses" && "expenseDate" in parsed.data
      ? await classifyExpense(parsed.data) : parsed.data;
    if ("financeScope" in payload && payload.financeScope === "personal") await requireFinanceAccess(request);
    const data = await createResource(resource, payload);
    return apiSuccess(data, "Đã thêm dữ liệu", 201);
  } catch (error) {
    return authErrorResponse(error) ?? apiError(errorMessage(error), error instanceof DomainError ? error.status : 500);
  }
}
