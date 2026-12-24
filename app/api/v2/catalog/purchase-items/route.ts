import { apiSuccess } from "@/lib/api-response";
import { assertV2OperationsEnabled } from "@/lib/v2/feature-flag";
import { getV2Context } from "@/services/v2/context";
import { listPurchaseItems } from "@/services/v2/purchase-receipt.service";
import { v2ErrorResponse } from "@/services/v2/route";

export async function GET(request: Request) {
  try {
    assertV2OperationsEnabled();
    const context = await getV2Context(request);
    return apiSuccess(await listPurchaseItems(context));
  } catch (error) {
    return v2ErrorResponse(error);
  }
}
