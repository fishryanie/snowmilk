import { z } from "zod";
import { EXPENSE_PAYMENT_STATUSES } from "@/lib/expense-payment-status";
import { financeDirections, financeFundKinds, financeScopes, householdScopes } from "@/lib/finance";
import { isVietnamDateKey, vietnamDateKey } from "@/lib/vietnam-date";

const dateKey = z.string().refine(isVietnamDateKey);
const actualDate = dateKey.refine((value) => value <= vietnamDateKey(new Date()));
export const financeMonthSchema = z.string().refine((value) => isVietnamDateKey(`${value}-01`));

export const financeRangeSchema = z.object({ from: dateKey, to: dateKey })
  .refine(({ from, to }) => from <= to);

const financeFields = {
  date: dateKey,
  paidDate: actualDate.optional(),
  direction: z.enum(financeDirections),
  financeSourceId: z.string().trim().min(1).max(64),
  category: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(500),
  amount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  paymentStatus: z.enum(EXPENSE_PAYMENT_STATUSES),
  note: z.string().trim().max(1000).optional().default(""),
};

export const createFinanceEntrySchema = z.strictObject(financeFields)
  .refine((entry) => entry.direction !== "income" || (entry.paymentStatus === "paid" && !entry.paidDate), {
    message: "Doanh thu được ghi theo ngày nhận tiền.", path: ["paymentStatus"],
  })
  .refine((entry) => entry.direction !== "income" || entry.date <= vietnamDateKey(new Date()), {
    message: "Ngày nhận tiền không thể ở tương lai.", path: ["date"],
  });

export const updateFinanceEntrySchema = createFinanceEntrySchema;

export const financeEntryIdSchema = z.string().regex(/^[a-f\d]{24}$/i);

export const financeBudgetSchema = z.strictObject({
  month: financeMonthSchema,
  scope: z.enum(financeScopes),
  limit: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).nullable(),
});

export const financeFundMovementSchema = z.strictObject({
  id: z.uuid(),
  scope: z.enum(householdScopes),
  kind: z.enum(financeFundKinds),
  direction: z.enum(["deposit", "withdrawal"]),
  date: actualDate,
  amount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  note: z.string().trim().max(500).optional().default(""),
});
