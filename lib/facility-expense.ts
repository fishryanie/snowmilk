import { DEFAULT_LEGACY_PURCHASE_FUNDING_SOURCE } from "./purchase-funding";

// Only assets carry a code. Rent and repairs can have the same classification.
export const assetFilter = { "asset.code": { $exists: true } };

export function facilityExpense(record: Record<string, unknown>) {
  const {
    purchaseDate, name, totalAmount, fundingSource, note, legacyId, sourceSheet, sourceRow,
    createdAt, updatedAt, _id, ...asset
  } = record;
  if (typeof asset.code !== "string" || !asset.code.trim() || typeof name !== "string" || !name.trim() ||
      !(purchaseDate instanceof Date) || !Number.isFinite(purchaseDate.getTime()) ||
      typeof totalAmount !== "number" || !Number.isFinite(totalAmount) || totalAmount < 0) {
    throw new Error(`Tài sản không hợp lệ: ${_id ?? asset.code}`);
  }
  return {
    expenseDate: purchaseDate, paidAt: purchaseDate, paymentStatus: "paid",
    financeSourceId: "facilities", financeScope: "business",
    amount: totalAmount, description: name, fundingSource: fundingSource ?? DEFAULT_LEGACY_PURCHASE_FUNDING_SOURCE,
    asset, note, legacyId, sourceSheet, sourceRow, createdAt, updatedAt,
  };
}
