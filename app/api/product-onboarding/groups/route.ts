import { apiError, apiSuccess, errorMessage } from "@/lib/api-response";
import { changeProductGroup, groupChangeSchema } from "@/services/product-groups.service";
import { DomainError } from "@/services/v2/errors";

export async function POST(request: Request) {
  try {
    const parsed = groupChangeSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return apiError("Tên nhóm cần từ 1 đến 80 ký tự.", 422);
    return apiSuccess(await changeProductGroup(parsed.data));
  } catch (error) {
    return apiError(errorMessage(error), error instanceof DomainError ? error.status : 500);
  }
}
