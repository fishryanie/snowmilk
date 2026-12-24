import mongoose, { Schema } from "mongoose";
import { financeScopes } from "@/lib/finance";
import {
  DEFAULT_LEGACY_PURCHASE_FUNDING_SOURCE,
  PURCHASE_FUNDING_SOURCES,
} from "@/lib/purchase-funding";
import {
  DEFAULT_LEGACY_EXPENSE_PAYMENT_STATUS,
  EXPENSE_PAYMENT_STATUSES,
} from "@/lib/expense-payment-status";
import { addReadIndexes, schemaOptions, traceFields } from "./helpers";

const ExpenseSchema = new Schema(
  {
    expenseDate: { type: Date, required: true, index: true },
    financeScope: { type: String, enum: financeScopes },
    financeSourceId: { type: String, ref: "FinanceSource", required: true },
    financeDirection: { type: String, enum: ["expense"] },
    // Legacy invoices can carry a category. New entries use financeSourceId alone.
    category: { type: String, trim: true },
    description: { type: String, required: true, trim: true },
    asset: {
      code: { type: String, unique: true, sparse: true },
      category: String,
      quantity: Number,
      unitPrice: Number,
      residualValue: Number,
      usefulLifeMonths: Number,
      monthlyDepreciation: Number,
      isActive: Boolean,
      status: String,
    },
    milkLiters: { type: Number, min: 0 },
    milkUnitPrice: { type: Number, min: 0 },
    provider: { type: String, trim: true },
    accountingTreatment: {
      type: String,
      enum: ["operating_expense", "inventory_cost"],
      default: "operating_expense",
      required: true,
      index: true,
    },
    sourceType: {
      type: String,
      enum: ["manual", "purchase_sterilization"],
      default: "manual",
      required: true,
      index: true,
    },
    sourcePurchaseId: {
      type: Schema.Types.ObjectId,
      ref: "Purchase",
      index: { unique: true, sparse: true },
    },
    amount: { type: Number, min: 0, required: true },
    paymentStatus: {
      type: String,
      enum: EXPENSE_PAYMENT_STATUSES,
      default: DEFAULT_LEGACY_EXPENSE_PAYMENT_STATUS,
      required: true,
      index: true,
    },
    paidAt: { type: Date, index: true },
    paymentId: { type: Schema.Types.ObjectId, ref: "ExpensePayment" },
    fundingSource: {
      type: String,
      enum: PURCHASE_FUNDING_SOURCES,
      default: DEFAULT_LEGACY_PURCHASE_FUNDING_SOURCE,
      required: true,
      index: true,
    },
    isRecurring: { type: Boolean, default: false },
    note: String,
    ...traceFields,
  },
  schemaOptions,
);

addReadIndexes(ExpenseSchema, "expenses");

const cachedExpenseModel = mongoose.models.Expense;

if (
  process.env.NODE_ENV !== "production" &&
  cachedExpenseModel &&
  (!cachedExpenseModel.schema.path("fundingSource") ||
    !cachedExpenseModel.schema.path("asset.code") ||
    cachedExpenseModel.schema.path("category")?.isRequired ||
    !cachedExpenseModel.schema.path("paymentStatus") ||
    !cachedExpenseModel.schema.path("milkLiters") ||
    !cachedExpenseModel.schema.path("milkUnitPrice") ||
    !cachedExpenseModel.schema.path("financeSourceId") ||
    !cachedExpenseModel.schema.path("accountingTreatment") ||
    Boolean(cachedExpenseModel.schema.path("paymentMethod")))
) {
  mongoose.deleteModel("Expense");
}

export const Expense =
  mongoose.models.Expense ?? mongoose.model("Expense", ExpenseSchema);
