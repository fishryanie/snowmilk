import { apiSuccess } from "@/lib/api-response";
import { assertV2OperationsEnabled } from "@/lib/v2/feature-flag";
import { createPurchaseReceiptSchema } from "@/lib/validators/v2/purchase-receipts";
import { getV2Context } from "@/services/v2/context";
import {
  createPurchaseReceipt,
  listPurchaseReceipts,
} from "@/services/v2/purchase-receipt.service";
import { v2ErrorResponse } from "@/services/v2/route";

export async function GET(request: Request) {
  try {
    assertV2OperationsEnabled();
    const context = await getV2Context(request);
    return apiSuccess(await listPurchaseReceipts(context));
  } catch (error) {
    return v2ErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertV2OperationsEnabled();
    const [context, payload] = await Promise.all([
      getV2Context(request),
      request.json(),
    ]);
    return apiSuccess(
      await createPurchaseReceipt(
        context,
        createPurchaseReceiptSchema.parse(payload),
      ),
      "Đã ghi số lượng nhập, thành tiền và đơn giá.",
      201,
    );
  } catch (error) {
    return v2ErrorResponse(error);
  }
}
