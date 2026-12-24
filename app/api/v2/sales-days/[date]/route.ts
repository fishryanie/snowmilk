import { apiSuccess } from "@/lib/api-response";
import { assertV2OperationsEnabled } from "@/lib/v2/feature-flag";
import { saveSalesDayDraftSchema } from "@/lib/validators/v2/sales-days";
import { getV2Context } from "@/services/v2/context";
import {
  getSalesDay,
  saveSalesDayDraft,
} from "@/services/v2/sales-day.service";
import { v2ErrorResponse } from "@/services/v2/route";

type RouteContext = { params: Promise<{ date: string }> };

export async function GET(request: Request, { params }: RouteContext) {
  try {
    const [{ date }, context] = await Promise.all([
      params,
      getV2Context(request),
    ]);
    return apiSuccess(await getSalesDay(context, date));
  } catch (error) {
    return v2ErrorResponse(error);
  }
}

export async function PUT(request: Request, { params }: RouteContext) {
  try {
    assertV2OperationsEnabled();
    const [{ date }, context, payload] = await Promise.all([
      params,
      getV2Context(request),
      request.json(),
    ]);
    const input = saveSalesDayDraftSchema.parse(payload);
    return apiSuccess(
      await saveSalesDayDraft(context, date, input),
      "Đã lưu bản nháp cuối ngày.",
    );
  } catch (error) {
    return v2ErrorResponse(error);
  }
}
