import { financeMonthRange } from "@/lib/finance";

// Keep the original billing day even when one month ends earlier.
export function nextFixedExpenseDate(occurrence: string, billingDay: number) {
  const [year, month] = occurrence.split("-").map(Number);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const monthKey = `${nextYear}-${String(nextMonth).padStart(2, "0")}`;
  const lastDay = Number(financeMonthRange(monthKey).to.slice(-2));
  return `${monthKey}-${String(Math.min(lastDay, billingDay)).padStart(2, "0")}`;
}

export type FixedExpenseRecord = {
  _id: string;
  description: string;
  amount: number;
  financeScope: "business" | "personal";
  financeSourceId: string;
  nextDate: string;
};
