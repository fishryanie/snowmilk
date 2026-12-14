import mongoose, { Schema } from "mongoose";
import { schemaOptions } from "./helpers";

const FinanceBudgetSchema = new Schema({
  _id: { type: String, required: true },
  business: { type: Number, min: 1, default: null },
  personal: { type: Number, min: 1, default: null },
  family: { type: Number, min: 1, default: null },
}, schemaOptions);

export const FinanceBudget = mongoose.models.FinanceBudget ??
  mongoose.model("FinanceBudget", FinanceBudgetSchema);
