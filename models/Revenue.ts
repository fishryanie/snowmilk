import mongoose, { Schema, type Model } from "mongoose";
import { expenseScopes } from "@/lib/finance";

export type RevenueDocument = {
  saleDate: Date;
  financeSourceId: string;
  financeScope: "business" | "personal";
  cashReceived: number;
  bankTransferReceived: number;
};

const money = { type: Number, required: true, min: 0, validate: Number.isSafeInteger };
const schema = new Schema<RevenueDocument>({
  saleDate: { type: Date, required: true },
  financeSourceId: { type: String, required: true, ref: "RevenueType" },
  financeScope: { type: String, required: true, enum: expenseScopes },
  cashReceived: money,
  bankTransferReceived: money,
}, { versionKey: false });
schema.index({ saleDate: -1, _id: -1 });

// Keep the two legacy collections out of live reads, including during migration.
export const Revenue: Model<RevenueDocument> = mongoose.models.RevenueEntry ??
  mongoose.model("RevenueEntry", schema, "revenueentries");
