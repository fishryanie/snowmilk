import { z } from "zod";
import { DEFAULT_PRODUCT_GROUP } from "@/lib/product-groups";

const objectId = z
  .string()
  .regex(/^[a-f\d]{24}$/i, "Dữ liệu liên kết không hợp lệ");
const requiredText = z.string().trim().min(1);
const optionalText = z.string().trim().optional().default("");
const positive = z.coerce.number().positive();
const nonNegative = z.coerce.number().min(0);

const ingredientSchema = z.strictObject({
  source: z.literal("ingredient").optional(),
  ingredientId: objectId,
  quantity: positive,
  unit: requiredText,
});

const existingPackagingSchema = z.strictObject({
  source: z.literal("existing"),
  ingredientId: objectId,
  quantity: positive,
  openingPurchase: z
    .strictObject({
      packagePrice: positive,
      packageCount: positive.optional().default(1),
      supplier: optionalText,
    })
    .optional(),
});

const newPackagingSchema = z.strictObject({
  source: z.literal("new"),
  name: requiredText,
  purchaseUnit: requiredText,
  packageQuantity: positive,
  costUnit: requiredText,
  packagePrice: positive,
  packageCount: positive.optional().default(1),
  supplier: optionalText,
  quantity: positive,
});

export const productOnboardingSchema = z.strictObject({
  name: requiredText,
  groupName: z
    .string()
    .trim()
    .min(1, "Hãy nhập nhóm sản phẩm")
    .max(80, "Tên nhóm tối đa 80 ký tự")
    .optional()
    .default(DEFAULT_PRODUCT_GROUP),
  sellingPrice: nonNegative,
  milkMl: nonNegative.optional().default(0),
  extraCost: nonNegative.optional().default(0),
  ingredientItems: z
    .array(ingredientSchema)
    .min(1, "Sản phẩm cần ít nhất một nguyên liệu hoặc topping"),
  packagingItems: z
    .array(
      z.discriminatedUnion("source", [
        existingPackagingSchema,
        newPackagingSchema,
      ]),
    )
    .min(1, "Sản phẩm cần ít nhất một loại bao bì"),
  isActive: z.boolean().optional().default(true),
  note: optionalText,
});

export type ProductOnboardingInput = z.infer<typeof productOnboardingSchema>;
