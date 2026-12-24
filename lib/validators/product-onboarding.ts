import { productSchema } from '@/lib/storefront-core/validation';
import { z } from 'zod';
import { DEFAULT_PRODUCT_GROUP } from '@/lib/product-groups';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Dữ liệu liên kết không hợp lệ');
const requiredText = z.string().trim().min(1);
const optionalText = z.string().trim().optional().default('');
const positive = z.coerce.number().positive();

const ingredientSchema = z.strictObject({
  source: z.literal('ingredient').optional(),
  ingredientId: objectId,
  quantity: positive,
  unit: requiredText,
});

const existingPackagingSchema = z.strictObject({
  source: z.literal('existing'),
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
  source: z.literal('new'),
  name: requiredText,
  purchaseUnit: requiredText,
  packageQuantity: positive,
  costUnit: requiredText,
  packagePrice: positive,
  packageCount: positive.optional().default(1),
  supplier: optionalText,
  quantity: positive,
});

export const productOnboardingSchema = z
  .strictObject({
    name: requiredText.max(120),
    expectedRevision: z.number().int().nonnegative().optional(),
    online: productSchema
      .omit({ name: true, price: true, toppingSelection: true })
      .extend({ category: z.string().trim().max(80) })
      .optional(),
    groupName: z
      .string()
      .trim()
      .min(1, 'Hãy nhập nhóm sản phẩm')
      .max(80, 'Tên nhóm tối đa 80 ký tự')
      .optional()
      .default(DEFAULT_PRODUCT_GROUP),
    sellingPrice: productSchema.shape.price,
    deferCost: z.boolean().optional(),
    costEstimateNote: z.string().trim().max(500).optional(),
    ingredientItems: z.array(ingredientSchema),
    packagingItems: z.array(z.discriminatedUnion('source', [existingPackagingSchema, newPackagingSchema])),
    isActive: z.boolean().optional().default(true),
    note: optionalText,
  })
  .refine(
    input =>
      input.deferCost
        ? !!input.online && !input.ingredientItems.length && !input.packagingItems.length
        : input.ingredientItems.length > 0 && input.packagingItems.length > 0,
    { message: 'Chọn nguyên liệu và bao bì để tính giá vốn.' },
  );

export type ProductOnboardingInput = z.infer<typeof productOnboardingSchema>;
