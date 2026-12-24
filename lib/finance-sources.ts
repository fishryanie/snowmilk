import { isFacilityExpenseCategory, MILK_STERILIZATION_EXPENSE_CATEGORY } from "@/lib/expense-categories";
import type { FinanceDirection } from "@/lib/finance";

export type FinanceSource = {
  id: string;
  name: string;
  direction: FinanceDirection;
  scope: "business" | "personal";
  // Unset keeps the built-in default. Null explicitly selects the entire scope.
  comparisonIncomeId?: string | null;
};

export const defaultSources: FinanceSource[] = [
  { id: "milk-shop", name: "Bán sữa", direction: "income", scope: "business" },
  { id: "eboost-salary", name: "Lương Eboost", direction: "income", scope: "personal" },
  { id: "afternoon-rent", name: "Tiền share mặt bằng buổi chiều", direction: "income", scope: "business" },
  { id: "milk-purchases", name: "Nhập hàng bán sữa", direction: "expense", scope: "business" },
  { id: "operations", name: "Vận hành tiệm", direction: "expense", scope: "business" },
  { id: "facilities", name: "Cơ sở vật chất", direction: "expense", scope: "business" },
  { id: "personal", name: "Cá nhân", direction: "expense", scope: "personal" },
];

export type SourceCatalog = { sources: FinanceSource[] };
export const sourceCatalogUrl = "/api/finance/sources";

export function normalizeSourceName(name: string) {
  return name.normalize("NFC").trim().replace(/\s+/gu, " ");
}

export function sourceNameKey(name: string) {
  return normalizeSourceName(name).toLocaleLowerCase("vi");
}

export type ExpenseClassification = {
  financeSourceId?: string;
  financeScope?: string;
  category?: string;
  accountingTreatment?: string;
  sourceType?: string;
  facility?: boolean;
};

export function isPurchaseCost(record: ExpenseClassification) {
  return record.sourceType === "purchase_sterilization" ||
    record.accountingTreatment === "inventory_cost" ||
    record.category === MILK_STERILIZATION_EXPENSE_CATEGORY;
}

// Used for migration and for records written by older clients during rollout.
export function expenseSourceId(record: ExpenseClassification) {
  if (record.financeSourceId) return record.financeSourceId;
  if (record.financeScope === "personal" || record.financeScope === "family") return "personal";
  if (isPurchaseCost(record)) return "milk-purchases";
  return record.facility || isFacilityExpenseCategory(record.category) ? "facilities" : "operations";
}

export function sourceOptions(sources: FinanceSource[], direction: FinanceDirection) {
  return sources.filter((source) => source.direction === direction)
    .map(({ id, name, scope }) => ({
      value: id,
      label: scope === "personal" && id !== "personal" ? name + " (riêng tư)" : name,
    }));
}
