import { expect, test } from "bun:test";
import { buildFinanceReport, cashFlowsByExpenseGroup } from "./finance-report";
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
const milkReceipt = { saleDate: first, financeSourceId: "milk-shop", cashReceived: 300, bankTransferReceived: 200 };
const period = { from, to, sources, revenues: [], purchases: [], expenses: [] };

test("totals and daily values reconcile with independent income and expense sources", () => {
  const report = buildFinanceReport({
    ...period,
    revenues: [milkReceipt, { saleDate: first, cashReceived: 0, bankTransferReceived: 25, financeSourceId: "cakes" }, { saleDate: last, cashReceived: 0, bankTransferReceived: 75, financeSourceId: "cakes" }],
    purchases: [{ purchaseDate: first, totalAmount: 100 }],
    expenses: [
      { expenseDate: last, amount: 200, financeSourceId: "facilities", asset: { code: "TS-01" } },
      { expenseDate: last, category: "Sửa chữa", amount: 40 },
      { expenseDate: last, category: "Điện", amount: 20 },
      { expenseDate: last, category: "Mặt bằng", financeSourceId: "delivery", amount: 25 },
      { expenseDate: first, financeScope: "family", amount: 35 },
      { expenseDate: first, accountingTreatment: "inventory_cost", amount: 50, paymentStatus: "unpaid" },
    ],
  });
  expect(report.kpis).toMatchObject({
    equipmentTotal: 200, facilityExpenseTotal: 40, revenue: 600, cashReceived: 300, bankTransferReceived: 300, expenseTotal: 470, balance: 130, cashOut: 420, netCashFlow: 180, outstandingExpenseTotal: 50,
  });
  expect(report.daily.map(({ revenue, expenseTotal }) => [revenue, expenseTotal])).toEqual([[525, 185], [75, 285]]);
  expect(report.bySource.map(({ id, direction, amount }) => [id, direction, amount])).toEqual([
    ["milk-shop", "income", 500], ["eboost-salary", "income", 0], ["afternoon-rent", "income", 0], ["milk-purchases", "expense", 150],
    ["operations", "expense", 20], ["facilities", "expense", 240], ["personal", "expense", 35],
    ["cakes", "income", 100], ["delivery", "expense", 25],
  ]);
  expect(report.bySource.find((source) => source.id === "milk-purchases")?.cashOut).toBe(100);
  expect(report.bySource.reduce((total, source) => total + source.cashOut, 0)).toBe(report.kpis.cashOut);
  for (const source of report.bySource) {
    expect(source.daily.reduce((total, item) => total + item.amount, 0)).toBe(source.amount);
  }
});

test("each group uses its own payments and milk purchases use only milk sales", () => {
  const report = buildFinanceReport({
    ...period,
    sources: [...sources, { id: "salary", name: "Lương", direction: "income", scope: "personal" }],
    revenues: [milkReceipt,
      { saleDate: first, cashReceived: 0, bankTransferReceived: 250, financeSourceId: "cakes" },
      { saleDate: first, cashReceived: 0, bankTransferReceived: 900, financeSourceId: "salary" },
    ],
    purchases: [{ purchaseDate: first, totalAmount: 100 }],
    expenses: [
      { expenseDate: first, amount: 80, financeSourceId: "facilities", asset: { code: "TS-01" } },
      { expenseDate: first, financeSourceId: "milk-purchases", amount: 30, paymentStatus: "unpaid" },
      { expenseDate: vietnamDayBoundary("2026-09-30"), paidAt: first, financeSourceId: "milk-purchases", amount: 20 },
      { expenseDate: first, financeSourceId: "operations", amount: 60 },
      { expenseDate: first, financeSourceId: "personal", amount: 150 },
      { expenseDate: first, financeSourceId: "delivery", amount: 25 },
    ],
  });
  const groups = cashFlowsByExpenseGroup(report.bySource);
  expect(groups.map(({ id, cashIn, cashOut }) => [id, cashIn, cashOut])).toEqual([
    ["milk-purchases", 500, 120],
    ["operations", 750, 60],
    ["facilities", 750, 80],
    ["personal", 900, 150],
    ["delivery", 750, 25],
  ]);
  expect(groups.find(({ id }) => id === "milk-purchases")?.incomeId).toBe("milk-shop");
  expect(groups.find(({ id }) => id === "delivery")?.incomeOptions.map(({ id }) => id)).toEqual(["", "milk-shop", "afternoon-rent", "cakes"]);
  expect(groups.find(({ id }) => id === "personal")?.incomeOptions.map(({ id }) => id)).toEqual(["", "eboost-salary", "salary"]);
  expect(groups.reduce((sum, group) => sum + group.cashOut, 0)).toBe(report.kpis.cashOut);
});

test("saved comparisons use current period receipts without reclassifying payments", () => {
  const report = buildFinanceReport({
    ...period,
    revenues: [milkReceipt, { saleDate: last, cashReceived: 0, bankTransferReceived: 100, financeSourceId: "cakes" }],
    expenses: [{ expenseDate: last, amount: 25, financeSourceId: "delivery" }],
    sources: sources.map((source) => source.id === "delivery" ? { ...source, comparisonIncomeId: "cakes" } : source),
  });
  const delivery = cashFlowsByExpenseGroup(report.bySource).find(({ id }) => id === "delivery");
  expect(delivery).toMatchObject({ incomeId: "cakes", cashIn: 100, cashOut: 25 });
  expect(report.kpis).toMatchObject({ cashIn: 600, cashOut: 25 });
  const next = report.bySource.map((source) => source.id === "cakes" ? { ...source, amount: 0 } : source);
  expect(cashFlowsByExpenseGroup(next).find(({ id }) => id === "delivery"))
    .toMatchObject({ incomeId: "cakes", cashIn: 0, cashOut: 25 });
});

test("explicit totals override the milk default and stale or private links fall back safely", () => {
  const report = buildFinanceReport({
    ...period,
    revenues: [milkReceipt, { saleDate: first, cashReceived: 0, bankTransferReceived: 100, financeSourceId: "cakes" }],
  });
  function milk(comparisonIncomeId: string | null) {
    const rows = report.bySource.map((row) => row.id === "milk-purchases" ? { ...row, comparisonIncomeId } : row);
    return cashFlowsByExpenseGroup(rows).find(({ id }) => id === "milk-purchases");
  }
  expect(milk(null)).toMatchObject({ incomeId: "", cashIn: 600 });
  expect(milk("cakes")).toMatchObject({ incomeId: "cakes", cashIn: 100 });
  expect(milk("removed")).toMatchObject({ incomeId: "milk-shop", cashIn: 500 });
  const privateRow = report.bySource.map((row) => row.id === "personal" ? { ...row, comparisonIncomeId: "cakes" } : row);
  expect(cashFlowsByExpenseGroup(privateRow).find(({ id }) => id === "personal"))
    .toMatchObject({ incomeId: "", cashIn: 0 });
});

test("other income cannot cover a period without milk sales in the milk comparison", () => {
  const report = buildFinanceReport({
    ...period,
    revenues: [{ saleDate: first, cashReceived: 0, bankTransferReceived: 250, financeSourceId: "cakes" }],
    purchases: [{ purchaseDate: first, totalAmount: 100 }],
  });
  expect(cashFlowsByExpenseGroup(report.bySource).find(({ id }) => id === "milk-purchases"))
    .toMatchObject({ cashIn: 0, cashOut: 100 });
});

test("settling an earlier bill does not create a second expense", () => {
  const report = buildFinanceReport({ ...period, expenses: [
    { expenseDate: vietnamDayBoundary("2026-09-30"), paidAt: first, amount: 350 },
    { expenseDate: last, paidAt: vietnamDayBoundary("2026-11-01"), amount: 250 },
  ] });
  expect(report.kpis).toMatchObject({ expenseTotal: 250, outstandingExpenseTotal: 250, cashOut: 350, netCashFlow: -350 });
  expect(report.bySource.find((source) => source.id === "operations")).toMatchObject({
    count: 1, amount: 250, cashOut: 350,
  });
});

test("default classification respects privacy and explicit source IDs before category hints", () => {
  expect(expenseSourceId({ financeScope: "family", category: "Mặt bằng" })).toBe("personal");
  expect(expenseSourceId({ financeSourceId: "delivery", category: "Mặt bằng" })).toBe("delivery");
  expect(expenseSourceId({ facility: true })).toBe("facilities");
  expect(sourceNameKey("  Cà   Phê ")).toBe(sourceNameKey("cà phê".normalize("NFD")));
  expect(sourceOptions(sources, "income").map(({ value }) => value)).toEqual(["milk-shop", "eboost-salary", "afternoon-rent", "cakes"]);
  expect(sourceOptions(sources, "expense").map(({ value }) => value)).not.toContain("cakes");
  expect(() => buildFinanceReport({ ...period, revenues: [{ ...milkReceipt, financeSourceId: "facilities" }] })).toThrow();
  expect(() => buildFinanceReport({ ...period, expenses: [{ expenseDate: first, financeSourceId: "milk-shop", amount: 20 }] })).toThrow();
});

test("manual entries require a source and whole positive amounts and cannot override scope", () => {
  const receipt = {
    financeSourceId: "personal", category: "Bánh", description: "Ăn sáng", direction: "expense",
    amount: 10, paymentStatus: "paid", date: "2024-01-01",
  };
  expect(createFinanceEntrySchema.safeParse(receipt).success).toBe(true);
  for (const fields of [{ direction: "income" }, { financeSourceId: undefined }, { amount: 0 }, { amount: 1.5 }, { scope: "business" }]) {
    expect(createFinanceEntrySchema.safeParse({ ...receipt, ...fields }).success).toBe(false);
  }
});
