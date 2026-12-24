import { apiSuccess } from "@/lib/api-response";
import { assertV2OperationsEnabled } from "@/lib/v2/feature-flag";
import { createRecipeVersionSchema } from "@/lib/validators/v2/recipes";
import { getV2Context } from "@/services/v2/context";
import { createConfiguredRecipeVersion } from "@/services/v2/recipe.service";
import { v2ErrorResponse } from "@/services/v2/route";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  try {
    assertV2OperationsEnabled();
    const [{ id }, context, payload] = await Promise.all([
      params,
      getV2Context(request),
      request.json(),
    ]);
    return apiSuccess(
      await createConfiguredRecipeVersion(
        context,
        id,
        createRecipeVersionSchema.parse(payload),
      ),
      "Đã tạo bản nháp công thức mới.",
      201,
    );
  } catch (error) {
    return v2ErrorResponse(error);
  }
}
