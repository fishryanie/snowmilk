import mongoose, { Schema, type Model } from "mongoose";
import { expenseScopes } from "@/lib/finance";
import type { FixedExpenseRecord } from "@/lib/fixed-expenses";

type FixedExpenseDocument = Omit<FixedExpenseRecord, "_id"> & {
  billingDay: number;
  stoppedOn?: string;
};

const fixedExpenseSchema = new Schema<FixedExpenseDocument>(
  {
    description: { type: String, required: true, trim: true },
    amount: { type: Number, min: 1, required: true },
    financeScope: { type: String, enum: expenseScopes, required: true },
    billingDay: { type: Number, min: 1, max: 31, required: true },
    nextDate: { type: String, required: true, index: true },
    stoppedOn: { type: String },
  },
  { timestamps: true, versionKey: false },
);

export const FixedExpense: Model<FixedExpenseDocument> =
  mongoose.models.FixedExpense ?? mongoose.model("FixedExpense", fixedExpenseSchema);
