import mongoose, { Schema, type Model } from "mongoose";
import { financeDirections, expenseScopes } from "@/lib/finance";
import type { FinanceSource } from "@/lib/finance-sources";

export type SourceDocument = Omit<FinanceSource, "id"> & { _id: string; nameKey: string };
const schema = new Schema<SourceDocument>({
  _id: { type: String, required: true },
  name: { type: String, required: true },
  nameKey: { type: String, required: true },
  direction: { type: String, enum: financeDirections, required: true, immutable: true },
  scope: { type: String, enum: expenseScopes, required: true, immutable: true },
  comparisonIncomeId: { type: String },
}, { versionKey: false });
schema.index({ direction: 1, nameKey: 1 }, { unique: true });

const cached = mongoose.models.FinanceSource;
if (process.env.NODE_ENV !== "production" && cached &&
  (!cached.schema.path("comparisonIncomeId") || cached.schema.path("name").options.immutable)) {
  mongoose.deleteModel("FinanceSource");
}

export const FinanceSourceModel: Model<SourceDocument> = mongoose.models.FinanceSource ??
  mongoose.model("FinanceSource", schema);

export const RevenueTypeModel: Model<SourceDocument> = mongoose.models.RevenueType ??
  mongoose.model("RevenueType", schema);
