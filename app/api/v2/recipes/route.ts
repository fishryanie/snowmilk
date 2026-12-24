import { apiSuccess } from "@/lib/api-response";
import { getV2Context } from "@/services/v2/context";
import { listRecipes } from "@/services/v2/recipe.service";
import { v2ErrorResponse } from "@/services/v2/route";

export async function GET(request: Request) {
  try {
    const context = await getV2Context(request);
    const skuCode = new URL(request.url).searchParams.get("skuCode") ?? undefined;
    return apiSuccess(await listRecipes(context, skuCode));
  } catch (error) {
    return v2ErrorResponse(error);
  }
}
