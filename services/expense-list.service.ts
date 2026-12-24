import { z } from "zod";
import { MILK_STERILIZATION_EXPENSE_CATEGORY } from "@/lib/expense-categories";
import type { ExpenseMonth, ExpenseRow } from "@/lib/expense-list";
import { isExpensePaid } from "@/lib/expense-payment-status";
import { expenseLogFilter, financeMonthRange } from "@/lib/finance";
import { expenseSourceId, isPurchaseCost, type ExpenseClassification } from "@/lib/finance-sources";
import { connectMongo } from "@/lib/mongodb";
import { financeEntryIdSchema } from "@/lib/validators/finance";
import { isVietnamDateKey, vietnamDateKey, vietnamDayBoundary } from "@/lib/vietnam-date";
import { Expense } from "@/models/Expense";
import { listFinanceSources, resolveFinanceSource } from "./finance-source.service";
import { DomainError } from "./v2/errors";

type StoredExpense = ExpenseClassification & {
  _id: unknown;
  expenseDate: Date;
  description: string;
  amount: number;
  paymentStatus?: string;
  sourcePurchaseId?: unknown;
  paymentId?: unknown;
};

function expenseRow(record: StoredExpense): ExpenseRow {
  const sterilization = record.category === MILK_STERILIZATION_EXPENSE_CATEGORY;
  const linked = record.paymentId || record.sourcePurchaseId || isPurchaseCost(record);
  return {
    id: String(record._id),
    date: vietnamDateKey(record.expenseDate),
    financeSourceId: expenseSourceId(record),
    description: sterilization ? `Tiệt trùng sữa · ${record.description}` : record.description,
    amount: record.amount,
    origin: sterilization ? "sterilization" : linked ? "linked" : "manual",
    unpaid: !isExpensePaid(record),
  };
}

export async function readExpenseMonth(month: string): Promise<ExpenseMonth> {
  await connectMongo();
  const { from, to } = financeMonthRange(month);
  const range = { $gte: vietnamDayBoundary(from), $lte: vietnamDayBoundary(to, true) };
  const [sources, expenses] = await Promise.all([
    listFinanceSources("expense"),
    Expense.find({ ...expenseLogFilter, expenseDate: range })
      .select("expenseDate description amount financeSourceId financeScope category paymentStatus paymentId sourceType sourcePurchaseId accountingTreatment")
      .lean<StoredExpense[]>(),
  ]);
  const rows = expenses.map(expenseRow);
  rows.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  return { rows, sources: sources.map(({ id, name }) => ({ id, name })) };
}

export const expenseInput = z.strictObject({
  date: z.string().refine(isVietnamDateKey),
  financeSourceId: z.string().trim().min(1).max(64),
  description: z.string().trim().min(1).max(500),
  amount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
});
export const expenseUpdate = expenseInput.extend({ id: financeEntryIdSchema, markPaid: z.boolean().optional() });

export async function saveExpense(input: z.infer<typeof expenseInput> | z.infer<typeof expenseUpdate>) {
  const source = await resolveFinanceSource(input.financeSourceId, "expense");
  const fields = {
    expenseDate: vietnamDayBoundary(input.date),
    financeSourceId: source.id, financeScope: source.scope,
    description: input.description, amount: input.amount,
  };
  if (!("id" in input)) {
    const created = await Expense.create({
      ...fields, paymentStatus: "paid", paidAt: fields.expenseDate,
      fundingSource: source.scope === "personal" ? "owner_capital" : "sales_revenue",
    });
    return String(created._id);
  }
  const { id } = input;
  const filter = {
    ...expenseLogFilter, _id: id, paymentId: null, sourcePurchaseId: null,
    category: { $ne: MILK_STERILIZATION_EXPENSE_CATEGORY },
    sourceType: { $ne: "purchase_sterilization" },
    accountingTreatment: { $ne: "inventory_cost" },
  };
  const current = await Expense.findOne(filter).select("expenseDate paidAt paymentStatus").lean<{
    expenseDate: Date; paidAt?: Date; paymentStatus?: string;
  }>();
  if (!current) throw new DomainError("Không thể sửa khoản chi này.", 409);
  const sameDay = current.paidAt && vietnamDateKey(current.paidAt) === vietnamDateKey(current.expenseDate);
  const markingPaid = input.markPaid && !isExpensePaid(current);
  const updated = await Expense.updateOne({
    ...filter, expenseDate: current.expenseDate, paymentStatus: current.paymentStatus ?? null,
  }, {
    $set: {
      ...fields,
      ...(sameDay && isExpensePaid(current) ? { paidAt: fields.expenseDate } : {}),
      ...(markingPaid ? { paymentStatus: "paid", paidAt: vietnamDayBoundary(vietnamDateKey(new Date())) } : {}),
    },
  }, { runValidators: true });
  if (!updated.matchedCount) throw new DomainError("Khoản chi đã thay đổi. Vui lòng tải lại.", 409);
  return id;
}
