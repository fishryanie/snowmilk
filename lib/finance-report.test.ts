import { expect, test } from "bun:test";
import { buildFinanceReport } from "./finance-report";
import { defaultSources, expenseSourceId, sourceNameKey, sourceOptions } from "./finance-sources";
import { vietnamDayBoundary } from "./vietnam-date";
import { createFinanceEntrySchema } from "./validators/finance";

const from = "2026-10-01";
const to = "2026-10-31";
const first = vietnamDayBoundary(from);
const last = vietnamDayBoundary(to, true);
const sources = [
  ...defaultSources,
  { id: "cakes", name: "Bánh", direction: "income" as const, scope: "business" as const },
  { id: "delivery", name: "Giao hàng", direction: "expense" as const, scope: "business" as const },
];
const period = { from, to, sources, sales: [], revenues: [], purchases: [], equipment: [], expenses: [] };

test("totals and daily values reconcile with independent income and expense sources", () => {
  const report = buildFinanceReport({
    ...period,
    sales: [{ saleDate: first, cashReceived: 300, bankTransferReceived: 200 }],
    revenues: [{ revenueDate: first, amount: 25, financeSourceId: "cakes" }, { revenueDate: last, amount: 75, financeSourceId: "cakes" }],
    purchases: [{ purchaseDate: first, totalAmount: 100 }],
    equipment: [{ purchaseDate: last, totalAmount: 200 }],
    expenses: [
      { expenseDate: last, category: "Sửa chữa", amount: 40 },
      { expenseDate: last, category: "Điện", amount: 20 },
      { expenseDate: last, category: "Mặt bằng", financeSourceId: "delivery", amount: 25 },
      { expenseDate: first, financeScope: "family", amount: 35 },
      { expenseDate: first, accountingTreatment: "inventory_cost", amount: 50, paymentStatus: "unpaid" },
    ],
  });
  expect(report.kpis).toMatchObject({
    revenue: 600, expenseTotal: 470, balance: 130, cashOut: 420, netCashFlow: 180, outstandingExpenseTotal: 50,
  });
  expect(report.daily.map(({ revenue, expenseTotal }) => [revenue, expenseTotal])).toEqual([[525, 185], [75, 285]]);
  expect(report.bySource.map(({ id, direction, amount }) => [id, direction, amount])).toEqual([
    ["milk-shop", "income", 500], ["milk-purchases", "expense", 150],
    ["operations", "expense", 20], ["facilities", "expense", 240], ["personal", "expense", 35],
    ["cakes", "income", 100], ["delivery", "expense", 25],
  ]);
  for (const source of report.bySource) {
    expect(source.daily.reduce((total, item) => total + item.amount, 0)).toBe(source.amount);
  }
});

test("settling an earlier bill does not create a second expense", () => {
  const report = buildFinanceReport({ ...period, expenses: [
    { expenseDate: vietnamDayBoundary("2026-09-30"), paidAt: first, amount: 350 },
    { expenseDate: last, paidAt: vietnamDayBoundary("2026-11-01"), amount: 250 },
  ] });
  expect(report.kpis).toMatchObject({ expenseTotal: 250, outstandingExpenseTotal: 250, cashOut: 350, netCashFlow: -350 });
  expect(report.bySource.find((source) => source.id === "operations")?.count).toBe(1);
});

test("default classification respects privacy and explicit source IDs before category hints", () => {
  expect(expenseSourceId({ financeScope: "family", category: "Mặt bằng" })).toBe("personal");
  expect(expenseSourceId({ financeSourceId: "delivery", category: "Mặt bằng" })).toBe("delivery");
  expect(expenseSourceId({ facility: true })).toBe("facilities");
  expect(sourceNameKey("  Cà   Phê ")).toBe(sourceNameKey("cà phê".normalize("NFD")));
  expect(sourceOptions(sources, "income").map(({ value }) => value)).toEqual(["cakes"]);
  expect(sourceOptions(sources, "expense").map(({ value }) => value)).not.toContain("cakes");
  expect(() => buildFinanceReport({ ...period, revenues: [{ revenueDate: first, financeSourceId: "facilities", amount: 20 }] })).toThrow();
  expect(() => buildFinanceReport({ ...period, expenses: [{ expenseDate: first, financeSourceId: "milk-shop", amount: 20 }] })).toThrow();
});

test("manual entries require a source and whole positive amounts and cannot override scope", () => {
  const receipt = {
    financeSourceId: "cakes", category: "Bánh", description: "Ngày bán", direction: "income",
    amount: 10, paymentStatus: "paid", date: "2024-01-01",
  };
  expect(createFinanceEntrySchema.safeParse(receipt).success).toBe(true);
  for (const fields of [{ financeSourceId: undefined }, { amount: 0 }, { amount: 1.5 }, { scope: "business" }]) {
    expect(createFinanceEntrySchema.safeParse({ ...receipt, ...fields }).success).toBe(false);
  }
});
