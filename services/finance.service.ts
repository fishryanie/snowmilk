import type { z } from "zod";
import { isExpensePaid } from "@/lib/expense-payment-status";
import {
  financeFundKinds,
  financeMonthRange,
  fundHasNonNegativeBalance,
  fundMovementAmount,
  householdEntryFilter,
  householdScopes,
  type FinanceBranch,
  type FinanceDirection,
  type FinanceEntry,
  type FinanceFundKind,
  type FinanceFundMovement,
  type FinanceMonthReport,
  type FinanceScope,
  type HouseholdScope,
} from "@/lib/finance";
import { connectMongo } from "@/lib/mongodb";
import { summarizeClosedPayrollFunds } from "@/lib/payroll";
import type { financeBudgetSchema, financeFundMovementSchema, updateFinanceEntrySchema } from "@/lib/validators/finance";
import { vietnamDateKey, vietnamDayBoundary } from "@/lib/vietnam-date";
import { Equipment } from "@/models/Equipment";
import { Expense } from "@/models/Expense";
import { FinanceBudget } from "@/models/FinanceBudget";
import { FinanceFund } from "@/models/FinanceFund";
import { PayrollPeriodSettlement } from "@/models/PayrollPeriodSettlement";
import { PayrollWithdrawal } from "@/models/PayrollWithdrawal";
import { Purchase } from "@/models/Purchase";
import { Sale } from "@/models/Sale";
import { PurchaseReceipt } from "@/models/v2/PurchaseReceipt";
import { DomainError } from "@/services/v2/errors";

type FinanceInput = z.infer<typeof updateFinanceEntrySchema>;

type HouseholdRecord = {
  _id: unknown;
  expenseDate: Date;
  financeScope: HouseholdScope;
  financeDirection?: FinanceDirection;
  category: string;
  description: string;
  amount: number;
  paymentStatus?: string | null;
  note?: string;
  paidAt?: Date | null;
};

function toFinanceEntry(record: HouseholdRecord): FinanceEntry {
  return {
    id: String(record._id),
    date: vietnamDateKey(record.expenseDate),
    paidDate: record.paidAt ? vietnamDateKey(record.paidAt) : undefined,
    scope: record.financeScope,
    direction: record.financeDirection ?? "expense",
    category: record.category,
    description: record.description,
    amount: record.amount,
    paymentStatus: isExpensePaid(record) ? "paid" : "unpaid",
    note: record.note ?? "",
  };
}

export async function listFinanceEntries(from: string, to: string): Promise<FinanceEntry[]> {
  await connectMongo();
  const range = { $gte: vietnamDayBoundary(from), $lte: vietnamDayBoundary(to, true) };
  const records = await Expense.find({
    ...householdEntryFilter,
    $or: [{ expenseDate: range }, { paidAt: range }],
  })
    .select("expenseDate paidAt financeScope financeDirection category description amount paymentStatus note")
    .sort({ expenseDate: -1, _id: -1 })
    .lean<HouseholdRecord[]>();
  return records.map(toFinanceEntry);
}

function entryFields(entry: FinanceInput) {
  const { date, scope, direction, paymentStatus, amount, category, description, note } = entry;
  return {
    amount, category, description, note,
    expenseDate: vietnamDayBoundary(date),
    financeScope: scope,
    financeDirection: direction,
    paymentStatus: direction === "income" ? "paid" : paymentStatus,
  };
}

function entryPaymentDate(entry: FinanceInput, existing?: { paidAt?: Date | null; paymentStatus?: string | null }) {
  if (entry.direction === "income") return vietnamDayBoundary(entry.date);
  if (entry.paidDate) return vietnamDayBoundary(entry.paidDate);
  if (existing && isExpensePaid(existing)) return existing.paidAt ?? vietnamDayBoundary(entry.date);
  return vietnamDayBoundary(existing ? vietnamDateKey(new Date()) : entry.date);
}

export async function createFinanceEntry(entry: FinanceInput) {
  await connectMongo();
  const fields = entryFields(entry);
  const record = await Expense.create({
    ...fields,
    ...(fields.paymentStatus === "paid" ? { paidAt: entryPaymentDate(entry) } : {}),
  });
  return String(record._id);
}

export async function updateFinanceEntry(id: string, entry: FinanceInput) {
  await connectMongo();
  const filter = { ...householdEntryFilter, _id: id };
  const existing = await Expense.findOne(filter).select("paidAt paymentStatus").lean();
  if (!existing) return false;
  const fields = entryFields(entry);
  const paymentUpdate = fields.paymentStatus === "paid"
    ? { $set: { ...fields, paidAt: entryPaymentDate(entry, existing) } }
    : { $set: fields, $unset: { paidAt: 1 } };
  const result = await Expense.updateOne(filter, paymentUpdate, {
    runValidators: true,
  });
  return result.matchedCount > 0;
}

export async function deleteFinanceEntry(id: string) {
  await connectMongo();
  const result = await Expense.deleteOne({ ...householdEntryFilter, _id: id });
  return result.deletedCount > 0;
}

type FundDocument = {
  scope: HouseholdScope;
  kind: FinanceFundKind;
  revision: number;
  movements: FinanceFundMovement[];
};

export async function saveFinanceBudget({ month, scope, limit }: z.infer<typeof financeBudgetSchema>) {
  await connectMongo();
  await FinanceBudget.updateOne({ _id: month }, { $set: { [scope]: limit } }, { upsert: true });
}

export async function recordFundMovement({ scope, kind, ...movement }: z.infer<typeof financeFundMovementSchema>) {
  await connectMongo();
  const _id = `${scope}:${kind}`;
  await FinanceFund.updateOne({ _id }, { $setOnInsert: { scope, kind } }, { upsert: true });

  // Check the whole dated balance before appending, and retry if another write won.
  for (let attempt = 0; attempt < 5; attempt++) {
    const fund = await FinanceFund.findById(_id).lean<FundDocument>();
    if (!fund) break;
    const previous = fund.movements.find((item) => item.id === movement.id);
    if (previous) {
      if (previous.date !== movement.date || previous.direction !== movement.direction ||
          previous.amount !== movement.amount || previous.note !== movement.note) {
        throw new DomainError("Mã giao dịch quỹ đã được dùng cho nội dung khác.", 409);
      }
      return;
    }
    if (!fundHasNonNegativeBalance([...fund.movements, movement])) {
      throw new DomainError("Quỹ không đủ số dư tại ngày đã chọn.", 409);
    }
    const result = await FinanceFund.updateOne(
      { _id, revision: fund.revision },
      { $push: { movements: movement }, $inc: { revision: 1 } },
    );
    if (result.modifiedCount) return;
  }
  throw new DomainError("Quỹ vừa thay đổi. Vui lòng thử lại.", 409);
}

function sumAmounts<T>(records: T[], amount: (record: T) => number | null | undefined) {
  return records.reduce((total, record) => total + (amount(record) ?? 0), 0);
}

function addSpending(branch: FinanceBranch, category: string, amount: number) {
  if (!amount) return;
  branch.cashOut += amount;
  const label = category.trim() || "Khác";
  const existing = branch.spending.find((line) => line.category.localeCompare(label, "vi", { sensitivity: "accent" }) === 0);
  if (existing) existing.amount += amount;
  else branch.spending.push({ category: label, amount });
}

function emptyBranch(): FinanceBranch {
  return { cashIn: 0, cashOut: 0, pending: 0, spending: [] };
}

export async function getFinanceMonth(month: string, organizationId?: string): Promise<FinanceMonthReport> {
  await connectMongo();
  const { from, to } = financeMonthRange(month);
  const dates = { $gte: vietnamDayBoundary(from), $lte: vietnamDayBoundary(to, true) };
  const inMonth = (date: string) => from <= date && date <= to;

  const [sales, purchases, receipts, expenses, equipment, withdrawals, settlements, budget, funds] = await Promise.all([
    Sale.find({ saleDate: dates }).select("cashReceived bankTransferReceived").lean(),
    Purchase.find({ purchaseDate: dates }).select("totalAmount").lean(),
    PurchaseReceipt.find({
      ...(organizationId ? { organizationId } : {}), status: "posted", businessDate: { $gte: from, $lte: to },
    }).select("totalAmountVnd").lean(),
    Expense.find({ $or: [
      { expenseDate: dates },
      { paidAt: dates },
      { expenseDate: { $lte: dates.$lte }, paymentStatus: "unpaid" },
      { expenseDate: { $lte: dates.$lte }, paidAt: { $gt: dates.$lte } },
    ] }).select("expenseDate paidAt financeScope financeDirection category description amount paymentStatus note")
      .sort({ expenseDate: -1, _id: -1 }).lean<Array<Omit<HouseholdRecord, "financeScope"> & { financeScope?: FinanceScope | null }>>(),
    Equipment.find({ purchaseDate: dates }).select("totalAmount").lean(),
    PayrollWithdrawal.find({ withdrawalDate: dates }).select("amount").lean(),
    PayrollPeriodSettlement.find({ period: { $lte: month } })
      .select("period allocatedTotal reserveFundsTotal workingCapitalReserve").lean(),
    FinanceBudget.findById(month).lean(),
    FinanceFund.find({}).select("scope kind movements").lean<FundDocument[]>(),
  ]);

  const branches = { business: emptyBranch(), personal: emptyBranch(), family: emptyBranch() };
  const entries: FinanceEntry[] = [];
  for (const expense of expenses) {
    const scope = expense.financeScope ?? "business";
    const branch = branches[scope];
    const expenseDate = vietnamDateKey(expense.expenseDate);
    const paidDate = expense.paidAt ? vietnamDateKey(expense.paidAt) : expenseDate;
    const paid = isExpensePaid(expense);
    if (expense.financeDirection === "income") {
      if (inMonth(expenseDate)) branch.cashIn += expense.amount;
    } else {
      if (paid && inMonth(paidDate)) addSpending(branch, expense.category, expense.amount);
      if (expenseDate <= to && (!paid || paidDate > to)) branch.pending += expense.amount;
    }
    if (scope !== "business") entries.push(toFinanceEntry({ ...expense, financeScope: scope }));
  }

  const purchaseTotal = sumAmounts(purchases, (row) => row.totalAmount) + sumAmounts(receipts, (row) => row.totalAmountVnd);
  const equipmentTotal = sumAmounts(equipment, (row) => row.totalAmount);
  const payrollPaid = sumAmounts(withdrawals, (row) => row.amount);
  const cashExpenseTotal = branches.business.cashOut;
  branches.business.cashIn += sumAmounts(sales, (row) => (row.cashReceived ?? 0) + (row.bankTransferReceived ?? 0));
  addSpending(branches.business, "Nhập hàng", purchaseTotal);
  addSpending(branches.business, "Máy móc và tài sản", equipmentTotal);
  addSpending(branches.business, "Lương đã trả", payrollPaid);
  for (const branch of Object.values(branches)) branch.spending.sort((a, b) => b.amount - a.amount);

  const fundSummaries = householdScopes.flatMap((scope) => financeFundKinds.map((kind) => {
    const history = funds.find((fund) => fund.scope === scope && fund.kind === kind)?.movements ?? [];
    const movements = history.filter((movement) => inMonth(movement.date)).sort((a, b) => b.date.localeCompare(a.date));
    return {
      scope, kind, movements,
      balance: sumAmounts(history.filter((movement) => movement.date <= to), fundMovementAmount),
      netDeposited: sumAmounts(movements, fundMovementAmount),
    };
  }));
  const reserveAllocated = summarizeClosedPayrollFunds(settlements).movements.find((row) => row.period === month)
    ?.reserveFundTransferTotal ?? 0;
  return {
    branches, entries, funds: fundSummaries,
    budgets: { business: budget?.business ?? null, personal: budget?.personal ?? null, family: budget?.family ?? null },
    business: { purchaseTotal, equipmentTotal, cashExpenseTotal, payrollPaid, reserveAllocated, salesDays: sales.length },
  };
}
