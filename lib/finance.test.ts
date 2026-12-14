import { expect, test } from "bun:test";
import { addCashFlows, cashFlowBalance, financeMonthRange, fundHasNonNegativeBalance, summarizeHousehold, type FinanceEntry, type FinanceFundMovement } from "./finance";

const entry: FinanceEntry = {
  id: "example",
  financeSourceId: "test",
  date: "2026-12-07",
  scope: "personal",
  direction: "income",
  category: "Khác",
  description: "Giao dịch thử nghiệm",
  amount: 200,
  paymentStatus: "paid",
  note: "",
};

test("consolidates actual cash flows and weights the total ratio by total income", () => {
  const { personal, family } = summarizeHousehold([
    entry,
    { ...entry, scope: "family", direction: "expense", amount: 80 },
    { ...entry, scope: "family", direction: "expense", amount: 500, paymentStatus: "unpaid" },
  ]);
  expect(personal).toEqual({ cashIn: 200, cashOut: 0 });
  expect(family).toEqual({ cashIn: 0, cashOut: 80 });
  const business = { cashIn: 100, cashOut: 160 };
  expect(cashFlowBalance(business)).toEqual({ amount: -60, rate: -0.6 });
  expect(cashFlowBalance(family)).toEqual({ amount: -80, rate: null });
  expect(cashFlowBalance(addCashFlows(addCashFlows(personal, family), business)))
    .toEqual({ amount: 60, rate: 0.2 });
});

test("month windows include the final calendar day", () => {
  expect(financeMonthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  expect(financeMonthRange("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
  expect(financeMonthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
});

test("a retroactive withdrawal cannot leave a fund negative on an earlier date", () => {
  const deposit: FinanceFundMovement = {
    id: "deposit", date: "2026-12-03", direction: "deposit", amount: 200_000, note: "",
  };
  const withdrawal = { ...deposit, id: "withdrawal", direction: "withdrawal" as const, amount: 80_000 };
  expect(fundHasNonNegativeBalance([withdrawal, deposit])).toBe(true);
  expect(fundHasNonNegativeBalance([deposit, { ...withdrawal, date: "2026-12-02" }])).toBe(false);
  expect(fundHasNonNegativeBalance([deposit, { ...withdrawal, amount: 200_001 }])).toBe(false);
});
