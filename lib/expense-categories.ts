export const MILK_STERILIZATION_EXPENSE_CATEGORY = "Tiệt trùng sữa";
export const FACILITY_EXPENSE_CATEGORY = "Cơ sở vật chất";
export const FACILITY_EXPENSE_CATEGORIES = [FACILITY_EXPENSE_CATEGORY, "Mặt bằng", "Sửa chữa"] as const;

export function isFacilityExpenseCategory(category: string | undefined) {
  return FACILITY_EXPENSE_CATEGORIES.some((value) => value === category);
}

const milkLitersFormatter = new Intl.NumberFormat("vi-VN", {
  maximumFractionDigits: 2,
});
const milkUnitPriceFormatter = new Intl.NumberFormat("vi-VN", {
  maximumFractionDigits: 0,
});

export function milkSterilizationDescription(
  milkLiters: number,
  milkUnitPrice: number,
) {
  if (milkLiters <= 0 || milkUnitPrice <= 0) return "";
  return `${milkLitersFormatter.format(milkLiters)} lít × ${milkUnitPriceFormatter.format(milkUnitPrice)} ₫/lít`;
}

export const EXPENSE_CATEGORY_OPTIONS = [
  "Điện",
  "Nước",
  "Mặt bằng",
  "Vận chuyển",
  "Marketing",
  "Sửa chữa",
  FACILITY_EXPENSE_CATEGORY,
  MILK_STERILIZATION_EXPENSE_CATEGORY,
  "Khác",
] as const;
