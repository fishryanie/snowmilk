import { apiSuccess } from "@/lib/api-response";
import { assertV2OperationsEnabled } from "@/lib/v2/feature-flag";
import { reopenSalesDaySchema } from "@/lib/validators/v2/sales-days";
import { getV2Context } from "@/services/v2/context";
import { reopenSalesDay } from "@/services/v2/sales-day.service";
import { v2ErrorResponse } from "@/services/v2/route";

type RouteContext = { params: Promise<{ date: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  try {
    assertV2OperationsEnabled();
    const [{ date }, context, payload] = await Promise.all([
      params,
      getV2Context(request),
      request.json(),
    ]);
    return apiSuccess(
      await reopenSalesDay(
        context,
        date,
        reopenSalesDaySchema.parse(payload),
      ),
      "Đã mở lại ngày và đảo các bút toán kho/doanh thu.",
    );
  } catch (error) {
    return v2ErrorResponse(error);
  }
}
