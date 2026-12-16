import type { ExpenseFacet, InvestmentFacet } from "@/lib/dashboard-queries";
import { isExpensePaid } from "@/lib/expense-payment-status";
import { expenseSourceId, type FinanceSource } from "@/lib/finance-sources";
import { vietnamDateKey } from "@/lib/vietnam-date";

type FinancePeriod = {
  from: string;
  to: string;
  sources: FinanceSource[];
  sales: { saleDate: Date; cashReceived: number; bankTransferReceived: number }[];
  revenues: { revenueDate: Date; financeSourceId: string; amount: number }[];
  purchases: InvestmentFacet["period"];
  equipment: InvestmentFacet["period"];
  expenses: ExpenseFacet["period"];
};

export type SourceStats = FinanceSource & {
  amount: number;
  cashOut: number;
  count: number;
  daily: { date: string; amount: number }[];
};

export function cashFlowsByExpenseGroup(sources: SourceStats[]) {
  const income = {
    business: [{ id: "", name: "Tổng thu của tiệm", amount: 0 }],
    personal: [{ id: "", name: "Tổng thu cá nhân", amount: 0 }],
  };
  for (const source of sources) {
    if (source.direction !== "income") continue;
    const options = income[source.scope];
    options[0].amount += source.amount;
    options.push({
      id: source.id,
      name: source.id === "milk-shop" ? "Doanh thu bán sữa" : source.name,
      amount: source.amount,
    });
  }

  return sources.filter((source) => source.direction === "expense").map((group) => {
    const { id, name, scope, cashOut, comparisonIncomeId } = group;
    const incomeOptions = income[scope];
    const defaultId = id === "milk-purchases" ? "milk-shop" : "";
    const requestedId = comparisonIncomeId === null ? "" : comparisonIncomeId ?? defaultId;
    const selected = incomeOptions.find((option) => option.id === requestedId)
      ?? incomeOptions.find((option) => option.id === defaultId)
      ?? incomeOptions[0];
    return { id, name, cashOut, cashIn: selected.amount, incomeId: selected.id, incomeOptions };
  });
}

function emptyDay(date: string) {
  return { date, revenue: 0, expenseTotal: 0, cashOut: 0, purchaseTotal: 0, equipmentTotal: 0 };
}

// Project each original document once. A payment changes cash on its payment date,
// never the cost incurred on the invoice date.
export function buildFinanceReport({ from, to, sources, sales, revenues, purchases, equipment, expenses }: FinancePeriod) {
  const buckets = new Map(sources.map((source) => [source.id, {
    ...source, amount: 0, cashOut: 0, count: 0, days: new Map<string, number>(),
  }]));
  const days = new Map<string, ReturnType<typeof emptyDay>>();
  const inPeriod = (date: string) => date >= from && date <= to;
  function day(date: string) {
    const row = days.get(date) ?? emptyDay(date);
    days.set(date, row);
    return row;
  }

  let outstandingExpenseTotal = 0;
  let operatingExpenseTotal = 0;
  let milkSalesCashOut = 0;
  let facilitiesCashOut = 0;
  let cashReceived = 0;
  let bankTransferReceived = 0;

  function record(sourceId: string, direction: FinanceSource["direction"], date: string, amount: number, paid?: string) {
    const source = buckets.get(sourceId);
    if (!source || source.direction !== direction) throw new Error("Giao dịch chưa có nguồn thu chi hợp lệ.");
    if (inPeriod(date)) {
      source.count++;
      source.amount += amount;
      source.days.set(date, (source.days.get(date) ?? 0) + amount);
      const row = day(date);
      if (direction === "income") row.revenue += amount;
      else {
        row.expenseTotal += amount;
        if (!paid || paid > to) outstandingExpenseTotal += amount;
      }
    }
    if (direction === "expense" && paid && inPeriod(paid)) {
      source.cashOut += amount;
      day(paid).cashOut += amount;
      if (sourceId === "facilities") facilitiesCashOut += amount;
      if (sourceId === "operations" || sourceId === "milk-purchases") milkSalesCashOut += amount;
    }
  }

  for (const sale of sales) {
    const date = vietnamDateKey(sale.saleDate);
    if (!inPeriod(date)) continue;
    cashReceived += sale.cashReceived;
    bankTransferReceived += sale.bankTransferReceived;
    record("milk-shop", "income", date, sale.cashReceived + sale.bankTransferReceived);
  }
  for (const receipt of revenues) {
    record(receipt.financeSourceId, "income", vietnamDateKey(receipt.revenueDate), receipt.amount);
  }
  for (const purchase of purchases) {
    const date = vietnamDateKey(purchase.purchaseDate);
    if (!inPeriod(date)) continue;
    day(date).purchaseTotal += purchase.totalAmount;
    record("milk-purchases", "expense", date, purchase.totalAmount, date);
  }
  for (const item of equipment) {
    const date = vietnamDateKey(item.purchaseDate);
    if (!inPeriod(date)) continue;
    day(date).equipmentTotal += item.totalAmount;
    record("facilities", "expense", date, item.totalAmount, date);
  }
  for (const expense of expenses) {
    const date = vietnamDateKey(expense.expenseDate);
    const paid = isExpensePaid(expense) ? vietnamDateKey(expense.paidAt ?? expense.expenseDate) : undefined;
    const sourceId = expenseSourceId(expense);
    record(sourceId, "expense", date, expense.amount, paid);
    if (inPeriod(date) && sourceId === "operations") operatingExpenseTotal += expense.amount;
  }

  const byDate = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date);
  const bySource: SourceStats[] = [...buckets.values()].map(({ days, ...source }) => ({
    ...source,
    daily: [...days].map(([date, amount]) => ({ date, amount })).sort(byDate),
  }));
  const daily = [...days.values()].sort(byDate).map((row) => ({
    ...row, cashIn: row.revenue, netCashFlow: row.revenue - row.cashOut,
  }));
  const sum = (field: "purchaseTotal" | "equipmentTotal" | "cashOut") =>
    daily.reduce((total, row) => total + row[field], 0);
  const totalFor = (direction: FinanceSource["direction"]) =>
    bySource.reduce((total, source) => total + (source.direction === direction ? source.amount : 0), 0);
  const revenue = totalFor("income");
  const expenseTotal = totalFor("expense");
  const cashOut = sum("cashOut");
  const equipmentTotal = sum("equipmentTotal");
  const purchaseTotal = sum("purchaseTotal");
  return {
    bySource,
    daily,
    kpis: {
      revenue, expenseTotal, balance: revenue - expenseTotal,
      cashIn: revenue, cashOut, netCashFlow: revenue - cashOut,
      cashReceived, bankTransferReceived, purchaseTotal, equipmentTotal, operatingExpenseTotal,
      outstandingExpenseTotal, facilitiesCashOut, milkSalesCashOut,
      cashExpenseTotal: cashOut - purchaseTotal - equipmentTotal,
      facilityExpenseTotal: (buckets.get("facilities")?.amount ?? 0) - equipmentTotal,
      activeCashFlowDays: daily.filter((item) => item.cashIn > 0 || item.cashOut > 0).length,
      positiveCashFlowDays: daily.filter((item) => item.netCashFlow > 0).length,
    },
  };
}

export type FinanceReport = ReturnType<typeof buildFinanceReport>;
