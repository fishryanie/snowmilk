import mongoose, { Schema, type Model } from "mongoose";
import { financeDirections, expenseScopes } from "@/lib/finance";
import type { FinanceSource } from "@/lib/finance-sources";

export type SourceDocument = Omit<FinanceSource, "id"> & { _id: string; nameKey: string };
const schema = new Schema<SourceDocument>({
  _id: { type: String, required: true },
  name: { type: String, required: true, immutable: true },
  nameKey: { type: String, required: true, immutable: true },
  direction: { type: String, enum: financeDirections, required: true, immutable: true },
  scope: { type: String, enum: expenseScopes, required: true, immutable: true },
}, { versionKey: false });
schema.index({ direction: 1, nameKey: 1 }, { unique: true });

export const FinanceSourceModel: Model<SourceDocument> = mongoose.models.FinanceSource ??
  mongoose.model("FinanceSource", schema);
