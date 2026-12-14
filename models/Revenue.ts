import mongoose, { Schema, type Model } from "mongoose";
import { expenseScopes } from "@/lib/finance";
import { schemaOptions } from "./helpers";

// Additional receipts only. The shop's daily closing stays in sales.
export type RevenueDocument = {
  revenueDate: Date;
  financeSourceId: string;
  financeScope: "business" | "personal";
  amount: number;
  category: string;
  description: string;
  note?: string;
};

const schema = new Schema<RevenueDocument>({
  revenueDate: { type: Date, required: true },
  financeSourceId: { type: String, required: true, ref: "FinanceSource" },
  financeScope: { type: String, required: true, enum: expenseScopes },
  amount: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  category: { type: String, required: true, trim: true },
  description: { type: String, required: true, trim: true },
  note: String,
}, schemaOptions);
schema.index({ revenueDate: -1, financeSourceId: 1 });

export const Revenue: Model<RevenueDocument> = mongoose.models.Revenue ?? mongoose.model("Revenue", schema);
