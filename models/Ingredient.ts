import { BATCH_CATEGORY, INGREDIENT_CATEGORIES } from "@/lib/ingredient-code";
import mongoose, { Schema } from "mongoose";
import { addReadIndexes, schemaOptions, traceFields } from "./helpers";

const IngredientSchema = new Schema(
  {
    code: { type: String, required: true, trim: true, unique: true },
    name: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: [...INGREDIENT_CATEGORIES, BATCH_CATEGORY],
      default: "Khác",
    },
    purchaseUnit: { type: String, trim: true },
    packageQuantity: { type: Number, min: 0, default: 1 },
    costUnit: { type: String, trim: true },
    referencePackagePrice: { type: Number, min: 0, default: 0 },
    useReferencePrice: Boolean,
    averageUnitCost: { type: Number, min: 0, default: 0 },
    yieldQuantity: { type: Number, min: 0 },
    yieldEstimated: Boolean,
    batchCost: { type: Number, min: 0 },
    components: {
      type: [new Schema({
        ingredientId: { type: Schema.Types.ObjectId, ref: "Ingredient", required: true },
        quantity: { type: Number, required: true, min: 0 },
        unit: { type: String, required: true, trim: true },
      }, { _id: false })],
      default: undefined,
    },
    hasCostWarning: Boolean,
    isActive: { type: Boolean, default: true },
    note: { type: String, trim: true },
    ...traceFields,
  },
  schemaOptions,
);

addReadIndexes(IngredientSchema, "ingredients");

if (process.env.NODE_ENV !== "production" && mongoose.models.Ingredient &&
  !mongoose.models.Ingredient.schema.path("useReferencePrice")) {
  mongoose.deleteModel("Ingredient");
}

export const Ingredient =
  mongoose.models.Ingredient ?? mongoose.model("Ingredient", IngredientSchema);
