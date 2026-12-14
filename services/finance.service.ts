import type { z } from "zod";
import { isExpensePaid } from "@/lib/expense-payment-status";
import {
  financeFundKinds,
  financeMonthRange,
  fundHasNonNegativeBalance,
  fundMovementAmount,
  householdEntryFilter,
  householdScopes,
  type FinanceEntry,
  type FinanceFundKind,
  type FinanceFundMovement,
  type FinanceMonthReport,
  type HouseholdScope,
} from "@/lib/finance";
import { connectMongo } from "@/lib/mongodb";
import type { financeBudgetSchema, financeFundMovementSchema, updateFinanceEntrySchema } from "@/lib/validators/finance";
import { vietnamDateKey, vietnamDayBoundary } from "@/lib/vietnam-date";
import { expenseSourceId, type FinanceSource } from "@/lib/finance-sources";
import { resolveFinanceSource } from "@/services/finance-source.service";
import { Revenue, type RevenueDocument } from "@/models/Revenue";
import { Expense } from "@/models/Expense";
import { FinanceBudget } from "@/models/FinanceBudget";
import { FinanceFund } from "@/models/FinanceFund";
import { DomainError } from "@/services/v2/errors";

type FinanceInput = z.infer<typeof updateFinanceEntrySchema>;

type HouseholdExpense = {
  _id: unknown;
  expenseDate: Date;
  financeScope: HouseholdScope;
  financeSourceId?: string;
  category: string;
  description: string;
  amount: number;
  paymentStatus?: string | null;
  note?: string;
  paidAt?: Date | null;
};

function toExpenseEntry(record: HouseholdExpense): FinanceEntry {
  return {
    id: String(record._id),
    date: vietnamDateKey(record.expenseDate),
    paidDate: record.paidAt ? vietnamDateKey(record.paidAt) : undefined,
    scope: record.financeScope,
    financeSourceId: expenseSourceId(record),
    direction: "expense",
    category: record.category,
    description: record.description,
    amount: record.amount,
    paymentStatus: isExpensePaid(record) ? "paid" : "unpaid",
    note: record.note ?? "",
  };
}

function toRevenueEntry(record: RevenueDocument & { _id: unknown }): FinanceEntry {
  return {
    id: String(record._id),
    date: vietnamDateKey(record.revenueDate),
    scope: record.financeScope,
    financeSourceId: record.financeSourceId,
    direction: "income",
    category: record.category,
    description: record.description,
    amount: record.amount,
    paymentStatus: "paid",
    note: record.note ?? "",
  };
}

export async function listFinanceEntries(from: string, to: string, includeOutstanding = false): Promise<FinanceEntry[]> {
  await connectMongo();
  const range = { $gte: vietnamDayBoundary(from), $lte: vietnamDayBoundary(to, true) };
  const [expenses, revenues] = await Promise.all([
    Expense.find({
      ...householdEntryFilter,
      $or: [
        { expenseDate: range }, { paidAt: range },
        ...(includeOutstanding ? [
          { expenseDate: { $lte: range.$lte }, paymentStatus: "unpaid" },
          { expenseDate: { $lte: range.$lte }, paidAt: { $gt: range.$lte } },
        ] : []),
      ],
    }).select("expenseDate paidAt financeScope financeSourceId category description amount paymentStatus note")
      .lean<HouseholdExpense[]>(),
    Revenue.find({ revenueDate: range }).lean(),
  ]);
  return [...expenses.map(toExpenseEntry), ...revenues.map(toRevenueEntry)]
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

function entryFields(entry: FinanceInput, financeScope: FinanceSource["scope"]) {
  const { financeSourceId, amount, category, description, note } = entry;
  return { financeSourceId, financeScope, amount, category, description, note };
}

function expenseFields(entry: FinanceInput, scope: FinanceSource["scope"]) {
  const expenseDate = vietnamDayBoundary(entry.date);
  return {
    ...entryFields(entry, scope), expenseDate, paymentStatus: entry.paymentStatus,
    ...(entry.paymentStatus === "paid" ? { paidAt: vietnamDayBoundary(entry.paidDate ?? entry.date) } : {}),
  };
}

export async function createFinanceEntry(entry: FinanceInput) {
  await connectMongo();
  const source = await resolveFinanceSource(entry.financeSourceId, entry.direction);
  if (entry.direction === "income") {
    const record = await Revenue.create({
      ...entryFields(entry, source.scope), revenueDate: vietnamDayBoundary(entry.date),
    });
    return String(record._id);
  }
  if (source.scope !== "personal") throw new DomainError("Ghi chi phí tiệm trong Sổ chi phí.");
  const record = await Expense.create(expenseFields(entry, source.scope));
  return String(record._id);
}

export async function updateFinanceEntry(id: string, entry: FinanceInput) {
  await connectMongo();
  const source = await resolveFinanceSource(entry.financeSourceId, entry.direction);
  if (entry.direction === "income") {
    const result = await Revenue.updateOne({ _id: id }, {
      $set: { ...entryFields(entry, source.scope), revenueDate: vietnamDayBoundary(entry.date) },
    }, { runValidators: true });
    return result.matchedCount > 0;
  }
  if (source.scope !== "personal") throw new DomainError("Chuyển khoản chi sang tiệm trong Sổ chi phí.");
  const result = await Expense.updateOne({ ...householdEntryFilter, _id: id }, {
    $set: expenseFields(entry, source.scope),
    ...(entry.paymentStatus === "unpaid" ? { $unset: { paidAt: 1 } } : {}),
  }, { runValidators: true });
  return result.matchedCount > 0;
}

export async function deleteFinanceEntry(id: string) {
  await connectMongo();
  const receipt = await Revenue.deleteOne({ _id: id });
  if (receipt.deletedCount) return true;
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

export async function getFinanceMonth(month: string): Promise<FinanceMonthReport> {
  await connectMongo();
  const { from, to } = financeMonthRange(month);
  const [entries, budget, funds] = await Promise.all([
    listFinanceEntries(from, to, true),
    FinanceBudget.findById(month).lean(),
    FinanceFund.find({}).select("scope kind movements").lean<FundDocument[]>(),
  ]);

  const fundSummaries = householdScopes.flatMap((scope) => financeFundKinds.map((kind) => {
    const history = funds.find((fund) => fund.scope === scope && fund.kind === kind)?.movements ?? [];
    return {
      scope,
      kind,
      movements: history.filter((movement) => from <= movement.date && movement.date <= to)
        .sort((a, b) => b.date.localeCompare(a.date)),
      balance: history.reduce((balance, movement) =>
        movement.date <= to ? balance + fundMovementAmount(movement) : balance, 0),
    };
  }));
  return {
    entries,
    funds: fundSummaries,
    budgets: { business: budget?.business ?? null, personal: budget?.personal ?? null, family: budget?.family ?? null },
  };
}
