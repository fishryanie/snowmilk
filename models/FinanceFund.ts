import mongoose, { Schema } from "mongoose";
import { financeFundKinds, householdScopes } from "@/lib/finance";
import { schemaOptions } from "./helpers";

const FinanceFundMovementSchema = new Schema({
  id: { type: String, required: true },
  date: { type: String, required: true },
  direction: { type: String, enum: ["deposit", "withdrawal"], required: true },
  amount: { type: Number, min: 1, required: true },
  note: { type: String, default: "" },
}, { _id: false, id: false });

const FinanceFundSchema = new Schema({
  _id: { type: String, required: true },
  scope: { type: String, enum: householdScopes, required: true },
  kind: { type: String, enum: financeFundKinds, required: true },
  revision: { type: Number, required: true, default: 0 },
  movements: { type: [FinanceFundMovementSchema], default: [] },
}, schemaOptions);

export const FinanceFund = mongoose.models.FinanceFund ??
  mongoose.model("FinanceFund", FinanceFundSchema);
