import { apiSuccess } from "@/lib/api-response";
import { getV2Context } from "@/services/v2/context";
import { listCatalogSkus } from "@/services/v2/catalog.service";
import { v2ErrorResponse } from "@/services/v2/route";

export async function GET(request: Request) {
  try {
    const context = await getV2Context(request);
    const data = await listCatalogSkus(context);
    return apiSuccess(data);
  } catch (error) {
    return v2ErrorResponse(error);
  }
}
