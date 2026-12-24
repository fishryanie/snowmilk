import { apiError, apiSuccess, errorMessage } from "@/lib/api-response";
import { classifyExpense } from "@/services/finance-source.service";
import { DomainError } from "@/services/v2/errors";
import {
  isResourceName,
  resourceSchemas,
} from "@/lib/validators/resources";
import {
  deleteResource,
  updateResource,
} from "@/services/resource.service";
import { deleteDivestmentClaim } from "@/services/divestment.service";

type Context = { params: Promise<{ resource: string; id: string }> };

export async function PUT(request: Request, context: Context) {
  const { resource, id } = await context.params;
  if (!isResourceName(resource)) return apiError("Tài nguyên không tồn tại", 404);
  if (resource === "divestments") {
    return apiError(
      "Không thể sửa tay số tiền đã thu hồi. Hãy xóa và chọn lại các khoản lịch sử.",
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
    const data = await updateResource(resource, id, payload);
    if (!data) return apiError("Không tìm thấy dữ liệu", 404);
    return apiSuccess(data, "Đã cập nhật dữ liệu");
  } catch (error) {
    return apiError(errorMessage(error), error instanceof DomainError ? error.status : 500);
  }
}

export async function DELETE(request: Request, context: Context) {
  const { resource, id } = await context.params;
  if (!isResourceName(resource)) return apiError("Tài nguyên không tồn tại", 404);
  try {
    const revision = new URL(request.url).searchParams.get("revision");
    if (resource === "products" && revision !== null && !/^\d+$/.test(revision)) {
      return apiError("Phiên bản sản phẩm không hợp lệ", 422);
    }
    const data =
      resource === "divestments"
        ? await deleteDivestmentClaim(id)
        : await deleteResource(resource, id, Number(revision));
    if (!data) return apiError("Không tìm thấy dữ liệu", 404);
    return apiSuccess(
      { id },
      resource === "divestments"
        ? "Đã xóa claim và đổi nguồn về Tiền cá nhân"
        : "Đã xóa dữ liệu",
    );
  } catch (error) {
    return apiError(errorMessage(error), error instanceof DomainError ? error.status : 500);
  }
}
