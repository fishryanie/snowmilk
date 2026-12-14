import type { z } from "zod";
import { isExpensePaid } from "@/lib/expense-payment-status";
import {
  financeFundKinds,
  financeMonthRange,
  fundHasNonNegativeBalance,
  fundMovementAmount,
  householdEntryFilter,
  householdScopes,
  type FinanceDirection,
  type FinanceEntry,
  type FinanceFundKind,
  type FinanceFundMovement,
  type FinanceMonthReport,
  type HouseholdScope,
} from "@/lib/finance";
import { connectMongo } from "@/lib/mongodb";
import type { financeBudgetSchema, financeFundMovementSchema, updateFinanceEntrySchema } from "@/lib/validators/finance";
import { vietnamDateKey, vietnamDayBoundary } from "@/lib/vietnam-date";
import { Expense } from "@/models/Expense";
import { FinanceBudget } from "@/models/FinanceBudget";
import { FinanceFund } from "@/models/FinanceFund";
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

export async function getFinanceMonth(month: string): Promise<FinanceMonthReport> {
  await connectMongo();
  const { from, to } = financeMonthRange(month);
  const dates = { $gte: vietnamDayBoundary(from), $lte: vietnamDayBoundary(to, true) };

  const [expenses, budget, funds] = await Promise.all([
    Expense.find({
      ...householdEntryFilter,
      $or: [
        { expenseDate: dates },
        { paidAt: dates },
        { expenseDate: { $lte: dates.$lte }, paymentStatus: "unpaid" },
        { expenseDate: { $lte: dates.$lte }, paidAt: { $gt: dates.$lte } },
      ],
    }).select("expenseDate paidAt financeScope financeDirection category description amount paymentStatus note")
      .sort({ expenseDate: -1, _id: -1 }).lean<HouseholdRecord[]>(),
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
    entries: expenses.map(toFinanceEntry),
    funds: fundSummaries,
    budgets: { business: budget?.business ?? null, personal: budget?.personal ?? null, family: budget?.family ?? null },
  };
}
