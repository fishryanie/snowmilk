import mongoose, { Schema } from "mongoose";
import { DEFAULT_PRODUCT_GROUP } from "@/lib/product-groups";
import { addReadIndexes, schemaOptions, traceFields } from "./helpers";

const ProductPackagingItemSchema = new Schema(
  {
    ingredientId: { type: Schema.Types.ObjectId, ref: "Ingredient" },
    ingredientCode: { type: String, trim: true },
    ingredientName: { type: String, required: true, trim: true },
    quantity: { type: Number, min: 0, required: true },
    costUnit: { type: String, trim: true },
    unitCost: { type: Number, min: 0, default: 0 },
    amount: { type: Number, min: 0, default: 0 },
  },
  { _id: false },
);

const ProductIngredientItemSchema = new Schema(
  {
    ingredientId: { type: Schema.Types.ObjectId, ref: "Ingredient", required: true },
    ingredientCode: { type: String, trim: true },
    itemName: { type: String, required: true, trim: true },
    quantity: { type: Number, min: 0, required: true },
    unit: { type: String, required: true, trim: true },
    costUnit: { type: String, required: true, trim: true },
    unitCost: { type: Number, min: 0, default: 0 },
    amount: { type: Number, min: 0, default: 0 },
  },
  { _id: false },
);

const ProductSchema = new Schema(
  {
    code: { type: String, required: true, trim: true, unique: true },
    name: { type: String, required: true, trim: true },
    groupName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
      default: DEFAULT_PRODUCT_GROUP,
      index: true,
    },
    toppingIngredientId: { type: Schema.Types.ObjectId, ref: "Ingredient" },
    sizeId: { type: Schema.Types.ObjectId, ref: "ProductSize" },
    recipeId: { type: Schema.Types.ObjectId, index: true },
    recipeCode: { type: String, trim: true },
    recipeName: { type: String, trim: true },
    productMode: {
      type: String,
      enum: ["legacy", "recipe", "composed"],
      default: "legacy",
      index: true,
    },
    toppingName: { type: String, trim: true },
    sizeName: { type: String, trim: true },
    milkMl: { type: Number, min: 0 },
    toppingGrams: { type: Number, min: 0, default: 0 },
    sellingPrice: { type: Number, min: 0, required: true },
    storeId: String,
    // Keep the published identifier when merging an existing recipe with an online item.
    onlineId: Schema.Types.ObjectId,
    revision: { type: Number, default: 1, min: 0 },
    category: { type: String, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 800 },
    imageUrl: String,
    imagePosition: String,
    badge: { type: String, trim: true, maxlength: 30 },
    unit: { type: String, trim: true, default: "phần" },
    status: { type: String, enum: ["available", "sold_out", "hidden"], default: "hidden" },
    sortOrder: { type: Number, default: 0, min: 0 },
    maxToppings: { type: Number, min: 1 },
    toppings: [{
      _id: false,
      id: { type: String, required: true },
      name: { type: String, required: true },
      price: { type: Number, required: true, min: 0 },
      available: { type: Boolean, required: true },
    }],
    milkCost: { type: Number, min: 0, default: 0 },
    recipeCost: { type: Number, min: 0, default: 0 },
    toppingCost: { type: Number, min: 0, default: 0 },
    ingredientItems: { type: [ProductIngredientItemSchema], default: [] },
    packagingCost: { type: Number, min: 0, default: 0 },
    packagingItems: { type: [ProductPackagingItemSchema], default: [] },
    // Legacy field retained for cleanup when a formula is saved or repriced.
    extraCost: { type: Number, min: 0 },
    overheadCost: { type: Number, min: 0, default: 0 },
    variableCost: { type: Number, min: 0, default: 0 },
    allocatedFixedCost: { type: Number, min: 0, default: 0 },
    fullCost: { type: Number, min: 0, default: 0 },
    hasCostWarning: { type: Boolean, default: false },
    costEstimateNote: { type: String, trim: true, maxlength: 500 },
    note: { type: String, trim: true },
    isActive: { type: Boolean, default: true },
    ...traceFields,
  },
  schemaOptions,
);

addReadIndexes(ProductSchema, "products");

const cachedProductModel = mongoose.models.Product;

if (
  process.env.NODE_ENV !== "production" &&
  cachedProductModel &&
  (!cachedProductModel.schema.path("onlineId") ||
    cachedProductModel.schema.path("extraCost")?.options.default !== undefined ||
    !cachedProductModel.schema.path("costEstimateNote") ||
    !cachedProductModel.schema.path("ingredientItems") ||
    !cachedProductModel.schema.path("groupName"))
) {
  mongoose.deleteModel("Product");
}

export const Product =
  mongoose.models.Product ?? mongoose.model("Product", ProductSchema);
