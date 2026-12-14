import { createHash } from "node:crypto";
import { Types } from "mongoose";
import { classifyExpense } from "@/services/finance-source.service";
import { expenseSourceId } from "@/lib/finance-sources";
import { DEFAULT_NEW_EXPENSE_PAYMENT_STATUS } from "@/lib/expense-payment-status";
import { nextFixedExpenseDate, type FixedExpenseRecord } from "@/lib/fixed-expenses";
import { connectMongo } from "@/lib/mongodb";
import { DEFAULT_LEGACY_PURCHASE_FUNDING_SOURCE } from "@/lib/purchase-funding";
import { vietnamDateKey, vietnamDayBoundary } from "@/lib/vietnam-date";
import { Expense } from "@/models/Expense";
import { FixedExpense } from "@/models/FixedExpense";

type FixedExpenseInput = Pick<FixedExpenseRecord, "description" | "amount" | "financeSourceId"> & {
  firstDate: string;
};

export async function listFixedExpenses() {
  await connectMongo();
  return FixedExpense.find({ stoppedOn: null })
    .select("description amount financeScope financeSourceId facility nextDate")
    .sort({ nextDate: 1, _id: 1 })
    .lean();
}

export async function createFixedExpense({ firstDate, ...fields }: FixedExpenseInput) {
  await connectMongo();
  return FixedExpense.create({
    ...await classifyExpense(fields),
    billingDay: Number(firstDate.slice(-2)),
    nextDate: firstDate,
  });
}

export async function stopFixedExpense(id: string, now = new Date()) {
  await connectMongo();
  return FixedExpense.findOneAndUpdate(
    { _id: id, stoppedOn: null },
    { $set: { stoppedOn: vietnamDateKey(now) } },
  );
}

export async function recordDueFixedExpenses(now = new Date()) {
  await connectMongo();
  const today = vietnamDateKey(now);
  const schedules = await FixedExpense.find({
    nextDate: { $lte: today },
    $or: [
      { stoppedOn: null },
      { $expr: { $lte: ["$nextDate", "$stoppedOn"] } },
    ],
  }).lean();

  let created = 0;
  for (const schedule of schedules) {
    const throughDate = schedule.stoppedOn && schedule.stoppedOn < today
      ? schedule.stoppedOn
      : today;
    let dueDate = schedule.nextDate;
    while (dueDate <= throughDate) {
      // Use MongoDB's unique _id so overlapping runs can only insert once.
      const occurrenceKey = createHash("sha256")
        .update(`fixed-expense:${schedule._id}:${dueDate}`)
        .digest("hex")
        .slice(0, 24);
      const entry = await Expense.updateOne(
        { _id: new Types.ObjectId(occurrenceKey) },
        {
          $setOnInsert: {
            expenseDate: vietnamDayBoundary(dueDate),
            financeScope: schedule.financeScope,
            financeSourceId: expenseSourceId(schedule),
            category: "Khác",
            description: schedule.description,
            amount: schedule.amount,
            paymentStatus: DEFAULT_NEW_EXPENSE_PAYMENT_STATUS,
            fundingSource: schedule.financeScope === "business"
              ? "sales_revenue"
              : DEFAULT_LEGACY_PURCHASE_FUNDING_SOURCE,
            isRecurring: true,
            createdAt: now,
            updatedAt: now,
          },
        },
        { upsert: true, runValidators: true, timestamps: false },
      );
      created += entry.upsertedCount;
      const nextDate = nextFixedExpenseDate(dueDate, schedule.billingDay);
      const advanced = await FixedExpense.updateOne(
        { _id: schedule._id, nextDate: dueDate },
        { $set: { nextDate } },
      );
      if (!advanced.modifiedCount) break;
      dueDate = nextDate;
    }
  }
  return created;
}
