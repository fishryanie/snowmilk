import { createHash } from "node:crypto";
import { z } from "zod";
import { apiError, apiSuccess, errorMessage } from "@/lib/api-response";
import { MILK_STERILIZATION_EXPENSE_CATEGORY } from "@/lib/expense-categories";
import { connectMongo } from "@/lib/mongodb";
import { businessExpenseFilter } from "@/lib/finance";
import { isVietnamDateKey, vietnamDateKey, vietnamDayBoundary } from "@/lib/vietnam-date";
import { Expense } from "@/models/Expense";
import { ExpensePayment } from "@/models/ExpensePayment";
import { DomainError, duplicateKey } from "@/services/v2/errors";

const settleSchema = z
  .object({
    ids: z
      .array(z.string().regex(/^[a-f\d]{24}$/i, "Mã chi phí không hợp lệ"))
      .min(1).max(500),
    paidAt: z
      .string()
      .refine(
        isVietnamDateKey,
        "Ngày thanh toán không hợp lệ",
      )
      .optional(),
  })
  .strict()
  .refine(({ ids }) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length);

type SettlementExpense = {
  _id: unknown;
  sourcePurchaseId?: unknown;
  provider?: string;
  fundingSource?: string;
  milkLiters?: number;
  amount?: number;
  paymentStatus?: string;
};

function groupKey(expense: SettlementExpense) {
  return `${expense.provider || "Chưa ghi nhà cung cấp"}\u0000${expense.fundingSource || "other"}`;
}

async function preparePayment(expenses: SettlementExpense[], paidAt: Date) {
  const ids = expenses.map((expense) => String(expense._id)).sort();
  const settlementKey = createHash("sha256").update(ids.join(",")).digest("hex");
  const existing = await ExpensePayment.findOne({ settlementKey });
  if (existing) return existing;
  if (expenses.some((expense) => expense.paymentStatus !== "unpaid")) {
    throw new DomainError("Một khoản trong danh sách đã được thanh toán.", 409);
  }

  const first = expenses[0];
  const lines = expenses.map((expense) => ({
    expenseId: expense._id,
    sourcePurchaseId: expense.sourcePurchaseId,
    milkLiters: Number(expense.milkLiters ?? 0),
    amount: Number(expense.amount ?? 0),
  }));
  try {
    return await ExpensePayment.create({
      settlementKey,
      paidAt,
      provider: first.provider || "Chưa ghi nhà cung cấp",
      fundingSource: first.fundingSource || "other",
      totalLiters: lines.reduce((total, line) => total + line.milkLiters, 0),
      totalAmount: lines.reduce((total, line) => total + line.amount, 0),
      lines,
    });
  } catch (error) {
    if (!duplicateKey(error)) throw error;
    const repeated = await ExpensePayment.findOne({ settlementKey });
    if (repeated) return repeated;
    throw new DomainError("Một khoản đang được xử lý trong phiếu thanh toán khác. Hãy tải lại danh sách.", 409);
  }
}

export async function POST(request: Request) {
  try {
    const parsed = settleSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return apiError(
        "Dữ liệu thanh toán không hợp lệ",
        422,
        parsed.error.flatten(),
      );
    }
    const today = vietnamDateKey(new Date());
    if (parsed.data.paidAt && parsed.data.paidAt > today) {
      return apiError("Ngày thanh toán không thể ở tương lai.", 422);
    }
    await connectMongo();
    await ExpensePayment.init();
    const paidAt = vietnamDayBoundary(parsed.data.paidAt ?? today, true);
    const expenses = (await Expense.find({
      ...businessExpenseFilter,
      _id: { $in: parsed.data.ids },
      category: MILK_STERILIZATION_EXPENSE_CATEGORY,
    }).lean()) as SettlementExpense[];
    if (expenses.length !== parsed.data.ids.length) {
      return apiError(
        "Có khoản tiệt trùng không còn trong danh sách.",
        409,
      );
    }

    const groups = new Map<string, SettlementExpense[]>();
    for (const expense of expenses) {
      const key = groupKey(expense);
      groups.set(key, [...(groups.get(key) ?? []), expense]);
    }

    const payments = [];
    for (const groupedExpenses of groups.values()) {
      const payment = await preparePayment(groupedExpenses, paidAt);
      if (parsed.data.paidAt && vietnamDateKey(payment.paidAt) !== parsed.data.paidAt) {
        return apiError("Phiếu đã có ngày thanh toán khác.", 409);
      }
      const result = await Expense.updateMany(
        {
          ...businessExpenseFilter,
          _id: { $in: groupedExpenses.map((expense) => expense._id) },
          $or: [{ paymentStatus: "unpaid", paymentId: null }, { paymentId: payment._id }],
        },
        {
          $set: {
            paymentStatus: "paid",
            paidAt: payment.paidAt,
            paymentId: payment._id,
          },
        },
      );
      if (result.matchedCount !== groupedExpenses.length) {
        return apiError("Có khoản đã thay đổi trong lúc thanh toán. Hãy tải lại danh sách để đối chiếu.", 409);
      }
      await ExpensePayment.updateOne({ _id: payment._id, completedAt: null }, { $set: { completedAt: new Date() } });
      payments.push(payment);
    }

    const updatedExpenses = await Expense.find({
      ...businessExpenseFilter,
      _id: { $in: parsed.data.ids },
    }).lean();
    return apiSuccess(
      {
        expenses: updatedExpenses.map((expense) => ({
          ...expense,
          id: String(expense._id),
        })),
        payments: payments.map((payment) => payment.toJSON()),
      },
      `Đã thanh toán ${expenses.length} khoản tiệt trùng`,
    );
  } catch (error) {
    return apiError(errorMessage(error), error instanceof DomainError ? error.status : 500);
  }
}
