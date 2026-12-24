import {
  calculateInlinePackagingUnitCost,
  calculateOnboardingProductCost,
} from "@/lib/calculations/product-onboarding";
import { applySellingFixedCost, calculateIngredientCostWithUnits, productCostRates } from "@/lib/calculations/costing";
import { calculateToppingRanking } from "@/lib/calculations/topping-ranking";
import { convertQuantity } from "@/lib/calculations/units";
import {
  ingredientCodePrefix,
  nextIngredientCode,
  type IngredientCategory,
} from "@/lib/ingredient-code";
import { connectMongo } from "@/lib/mongodb";
import { DEFAULT_LEGACY_PURCHASE_FUNDING_SOURCE } from "@/lib/purchase-funding";
import {
  DEFAULT_PRODUCT_GROUP,
  normalizeProductGroupName,
  productGroupBusinessLineCode,
} from "@/lib/product-groups";
import type { ProductOnboardingInput } from "@/lib/validators/product-onboarding";
import { vietnamDateKey, vietnamDayBoundary } from "@/lib/vietnam-date";
import { Ingredient } from "@/models/Ingredient";
import { Product } from "@/models/Product";
import { ProductGroup } from "@/models/ProductGroup";
import { Purchase } from "@/models/Purchase";

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isCodeCollision(error: unknown) {
  const mongoError = error as {
    code?: number;
    keyPattern?: Record<string, number>;
  };
  return mongoError.code === 11000 && Boolean(mongoError.keyPattern?.code);
}

async function nextProductCode() {
  const records = await Product.find({ code: /^SP-\d+$/ })
    .select("code")
    .lean();
  const max = records.reduce((current, record) => {
    const number = Number(String(record.code).replace("SP-", ""));
    return Number.isFinite(number) ? Math.max(current, number) : current;
  }, 0);
  return `SP-${String(max + 1).padStart(3, "0")}`;
}

async function canonicalProductGroupName(value: unknown) {
  const groupName = normalizeProductGroupName(value);
  const code = productGroupBusinessLineCode(groupName);
  const group = await ProductGroup.findOneAndUpdate(
    { code },
    {
      $set: { isActive: true },
      $setOnInsert: {
        code,
        name: groupName,
      },
    },
    { upsert: true, returnDocument: "after", runValidators: true },
  ).lean();
  return normalizeProductGroupName(group?.name ?? groupName);
}

async function createIngredientWithCode(
  payload: Record<string, unknown> & { category: IngredientCategory },
) {
  const prefix = ingredientCodePrefix(payload.category);
  const matchingCode = new RegExp(`^${prefix}-?\\d+$`, "i");

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const records = await Ingredient.find({ code: matchingCode })
      .select("code")
      .lean();
    const code = nextIngredientCode(
      payload.category,
      records.map((record) => record.code),
    );
    try {
      return await Ingredient.create({ ...payload, code });
    } catch (error) {
      if (!isCodeCollision(error) || attempt === 4) throw error;
    }
  }

  throw new Error("Không thể tạo mã bao bì. Vui lòng thử lại.");
}

async function createInlinePackaging(
  input: Extract<
    ProductOnboardingInput["packagingItems"][number],
    { source: "new" }
  >,
) {
  const duplicate = await Ingredient.exists({
    name: new RegExp(`^${escapeRegExp(input.name)}$`, "i"),
  });
  if (duplicate) {
    throw new Error(
      `Bao bì “${input.name}” đã tồn tại. Hãy chọn từ danh mục có sẵn.`,
    );
  }
  const unitCost = calculateInlinePackagingUnitCost(input);
  const ingredient = await createIngredientWithCode({
    name: input.name,
    category: "Bao bì",
    purchaseUnit: input.purchaseUnit,
    packageQuantity: input.packageQuantity,
    costUnit: input.costUnit,
    referencePackagePrice: input.packagePrice,
    averageUnitCost: unitCost,
    isActive: true,
    note: "Tạo nhanh khi thêm sản phẩm",
  });
  try {
    const purchase = await Purchase.create({
      purchaseDate: new Date(),
      ingredientId: ingredient._id,
      itemCode: ingredient.code,
      itemName: ingredient.name,
      category: ingredient.category,
      purchaseUnit: ingredient.purchaseUnit,
      packageCount: input.packageCount,
      packageQuantity: input.packageQuantity,
      costUnit: input.costUnit,
      referencePackagePrice: input.packagePrice,
      actualPackagePrice: input.packagePrice,
      convertedQuantity: input.packageCount * input.packageQuantity,
      totalAmount: input.packageCount * input.packagePrice,
      fundingSource: DEFAULT_LEGACY_PURCHASE_FUNDING_SOURCE,
      supplier: input.supplier,
      note: "Phiếu nhập đầu tiên tạo cùng sản phẩm",
    });
    return { ingredient, purchase, unitCost };
  } catch (error) {
    await Ingredient.findByIdAndDelete(ingredient._id);
    throw error;
  }
}

type PackagingMutation = {
  ingredientId: string;
  purchaseId: string;
  deleteIngredient: boolean;
  previousAverageUnitCost?: number;
  previousReferencePackagePrice?: number;
};

async function rollbackPackagingMutations(created: PackagingMutation[]) {
  await Promise.all(
    created.map(async (item) => {
      await Purchase.findByIdAndDelete(item.purchaseId);
      if (item.deleteIngredient) {
        await Ingredient.findByIdAndDelete(item.ingredientId);
        return;
      }
      await Ingredient.findByIdAndUpdate(item.ingredientId, {
        averageUnitCost: item.previousAverageUnitCost ?? 0,
        referencePackagePrice: item.previousReferencePackagePrice ?? 0,
      });
    }),
  );
}

async function resolvePackaging(
  items: ProductOnboardingInput["packagingItems"],
) {
  const existingIds = items.flatMap((item) =>
    item.source === "existing" ? [item.ingredientId] : [],
  );
  if (new Set(existingIds).size !== existingIds.length) {
    throw new Error("Một loại bao bì đang được chọn nhiều lần.");
  }
  const existing = await Ingredient.find({
    _id: { $in: existingIds },
    category: "Bao bì",
    isActive: true,
  }).lean();
  const existingById = new Map(
    existing.map((ingredient) => [String(ingredient._id), ingredient]),
  );
  if (existingIds.some((id) => !existingById.has(id))) {
    throw new Error("Có bao bì không tồn tại hoặc đã ngừng kích hoạt.");
  }

  const created: PackagingMutation[] = [];
  const resolved = [];
  try {
    for (const item of items) {
      if (item.source === "existing") {
        const ingredient = existingById.get(item.ingredientId)!;
        let unitCost = Number(ingredient.averageUnitCost ?? 0);
        if (unitCost <= 0) {
          if (!item.openingPurchase) {
            throw new Error(
              `${ingredient.name} chưa có giá vốn. Hãy nhập giá lốc đầu tiên ngay trong biểu mẫu.`,
            );
          }
          const packageQuantity = Number(ingredient.packageQuantity ?? 0);
          const costUnit = String(ingredient.costUnit ?? "").trim();
          if (packageQuantity <= 0 || !costUnit) {
            throw new Error(
              `${ingredient.name} chưa có quy cách hoặc đơn vị cost hợp lệ.`,
            );
          }
          const {
            packageCount: openingPackageCount,
            packagePrice: openingPackagePrice,
            supplier: openingSupplier,
          } = item.openingPurchase;
          unitCost = calculateInlinePackagingUnitCost({
            packageQuantity,
            packagePrice: openingPackagePrice,
          });
          const purchase = await Purchase.create({
            purchaseDate: new Date(),
            ingredientId: ingredient._id,
            itemCode: ingredient.code,
            itemName: ingredient.name,
            category: ingredient.category,
            purchaseUnit: ingredient.purchaseUnit,
            packageCount: openingPackageCount,
            packageQuantity,
            costUnit,
            referencePackagePrice: openingPackagePrice,
            actualPackagePrice: openingPackagePrice,
            convertedQuantity: openingPackageCount * packageQuantity,
            totalAmount: openingPackageCount * openingPackagePrice,
            fundingSource: DEFAULT_LEGACY_PURCHASE_FUNDING_SOURCE,
            supplier: openingSupplier,
            note: "Phiếu nhập đầu tiên tạo cùng sản phẩm",
          });
          try {
            await Ingredient.findByIdAndUpdate(ingredient._id, {
              averageUnitCost: unitCost,
              referencePackagePrice: openingPackagePrice,
            });
          } catch (error) {
            await Purchase.findByIdAndDelete(purchase._id);
            throw error;
          }
          created.push({
            ingredientId: String(ingredient._id),
            purchaseId: String(purchase._id),
            deleteIngredient: false,
            previousAverageUnitCost: Number(ingredient.averageUnitCost ?? 0),
            previousReferencePackagePrice: Number(
              ingredient.referencePackagePrice ?? 0,
            ),
          });
        }
        resolved.push({
          ingredientId: ingredient._id,
          ingredientCode: ingredient.code,
          ingredientName: ingredient.name,
          quantity: item.quantity,
          costUnit: ingredient.costUnit,
          unitCost,
          amount: item.quantity * unitCost,
        });
        continue;
      }

      const inline = await createInlinePackaging(item);
      created.push({
        ingredientId: String(inline.ingredient._id),
        purchaseId: String(inline.purchase._id),
        deleteIngredient: true,
      });
      resolved.push({
        ingredientId: inline.ingredient._id,
        ingredientCode: inline.ingredient.code,
        ingredientName: inline.ingredient.name,
        quantity: item.quantity,
        costUnit: inline.ingredient.costUnit,
        unitCost: inline.unitCost,
        amount: item.quantity * inline.unitCost,
      });
    }
    return { items: resolved, created };
  } catch (error) {
    await rollbackPackagingMutations(created);
    throw error;
  }
}

async function resolveIngredientUsage(
  items: ProductOnboardingInput["ingredientItems"],
) {
  const ingredientIds = items.map((item) => item.ingredientId);
  if (new Set(ingredientIds).size !== ingredientIds.length) {
    throw new Error("Một nguyên liệu đang được chọn nhiều lần.");
  }

  const ingredients = await Ingredient.find({
    _id: { $in: ingredientIds },
    category: { $ne: "Bao bì" },
    isActive: true,
  }).lean();
  const ingredientsById = new Map(
    ingredients.map((ingredient) => [String(ingredient._id), ingredient]),
  );
  if (ingredientIds.some((id) => !ingredientsById.has(id))) {
    throw new Error("Có nguyên liệu không tồn tại hoặc đã ngừng kích hoạt.");
  }

  const resolvedItems = items.map((item) => {
    const ingredient = ingredientsById.get(item.ingredientId)!;
    const costUnit = String(ingredient.costUnit ?? "").trim();
    if (!costUnit) throw new Error(`${ingredient.name} chưa có đơn vị cost.`);
    const unitCost = Number(ingredient.averageUnitCost ?? 0);
    return {
      ingredientId: ingredient._id,
      ingredientCode: ingredient.code,
      itemName: ingredient.name,
      quantity: item.quantity,
      unit: item.unit,
      costUnit,
      unitCost,
      amount: calculateIngredientCostWithUnits({
        quantity: item.quantity,
        quantityUnit: item.unit,
        unitCost,
        costUnit,
      }),
    };
  });
  const toppingItems = resolvedItems.filter(
    (item) => ingredientsById.get(String(item.ingredientId))?.category === "Topping",
  );
  const toppingCost = toppingItems.reduce((sum, item) => sum + item.amount, 0);
  return {
    ingredientItems: resolvedItems,
    milkCost: resolvedItems.reduce((sum, item) => sum + item.amount, 0) - toppingCost,
    toppingItems,
    toppingCost,
  };
}

async function buildProductPayload(input: ProductOnboardingInput) {
  const [usage, groupName] = await Promise.all([
    resolveIngredientUsage(input.ingredientItems),
    canonicalProductGroupName(input.groupName),
  ]);
  let packagingResult: Awaited<ReturnType<typeof resolvePackaging>> | null =
    null;
  try {
    packagingResult = await resolvePackaging(input.packagingItems);
    const packagingCost = packagingResult.items.reduce(
      (total, item) => total + item.amount,
      0,
    );
    const costs = calculateOnboardingProductCost({
      milkCost: usage.milkCost,
      toppingCost: usage.toppingCost,
      packagingCost,
      ...productCostRates,
      extraCost: input.extraCost,
    });
    const toppingGrams = usage.toppingItems.reduce((total, item) => {
      try {
        return total + convertQuantity(item.quantity, item.unit, "g");
      } catch {
        return total;
      }
    }, 0);
    const milkMl = input.milkMl;
    return {
      payload: {
        name: input.name,
        groupName,
        productMode: "composed",
        sizeName: milkMl > 0 ? `${milkMl} ml` : "",
        milkMl,
        toppingName: usage.toppingItems
          .map((item) => item.itemName)
          .join(", "),
        toppingGrams,
        ingredientItems: usage.ingredientItems,
        sellingPrice: input.sellingPrice,
        milkCost: usage.milkCost,
        recipeCost: usage.milkCost,
        toppingCost: usage.toppingCost,
        packagingCost,
        packagingItems: packagingResult.items,
        extraCost: input.extraCost,
        overheadCost: costs.overheadCost,
        variableCost: costs.variableCost,
        allocatedFixedCost: productCostRates.allocatedFixedCost,
        fullCost: costs.fullCost,
        hasCostWarning:
          usage.ingredientItems.some((item) => item.unitCost <= 0) ||
          packagingResult.items.some((item) => item.unitCost <= 0) ||
          costs.fullCost >= input.sellingPrice,
        isActive: input.isActive,
        note: input.note,
      },
      packagingCreated: packagingResult.created,
    };
  } catch (error) {
    if (packagingResult) {
      await rollbackPackagingMutations(packagingResult.created);
    }
    throw error;
  }
}

export async function loadProductOnboardingData() {
  await connectMongo();
  const now = new Date();
  const asOfDate = vietnamDateKey(now);
  const [products, groups, ingredients, purchases] =
    await Promise.all([
      Product.find().sort({ createdAt: -1 }).lean(),
      ProductGroup.find({ isActive: true }).sort({ name: 1 }).lean(),
      Ingredient.find({ isActive: true }).sort({ name: 1 }).lean(),
      Purchase.find({
        category: "Topping",
        purchaseDate: { $lte: vietnamDayBoundary(asOfDate, true) },
      })
        .select(
          "itemCode itemName category costUnit convertedQuantity purchaseDate",
        )
        .lean(),
    ]);
  const toppingRanking = calculateToppingRanking({
    ingredients,
    purchases,
    asOfDate,
    updatedAt: now,
  });
  const groupNames = new Set<string>([DEFAULT_PRODUCT_GROUP]);
  for (const group of groups) {
    groupNames.add(normalizeProductGroupName(group.name));
  }
  for (const product of products) {
    groupNames.add(normalizeProductGroupName(product.groupName));
  }
  return {
    products: products.map((product) => ({
      ...product,
      ...applySellingFixedCost(product, productCostRates.allocatedFixedCost),
    })),
    groups: [...groupNames].toSorted((left, right) =>
      left.localeCompare(right, "vi"),
    ),
    ingredients,
    toppingRanking,
  };
}

export async function createOnboardedProduct(input: ProductOnboardingInput) {
  await connectMongo();
  const duplicate = await Product.exists({
    name: new RegExp(`^${escapeRegExp(input.name)}$`, "i"),
  });
  if (duplicate) throw new Error("Tên sản phẩm đã tồn tại.");

  const built = await buildProductPayload(input);
  try {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        return await Product.create({
          code: await nextProductCode(),
          ...built.payload,
        });
      } catch (error) {
        if (!isCodeCollision(error) || attempt === 4) throw error;
      }
    }
    throw new Error("Không thể tạo mã sản phẩm. Vui lòng thử lại.");
  } catch (error) {
    await rollbackPackagingMutations(built.packagingCreated);
    throw error;
  }
}

export async function updateOnboardedProduct(
  id: string,
  input: ProductOnboardingInput,
) {
  await connectMongo();
  const [existing, duplicate] = await Promise.all([
    Product.findById(id).select("_id").lean(),
    Product.exists({
      _id: { $ne: id },
      name: new RegExp(`^${escapeRegExp(input.name)}$`, "i"),
    }),
  ]);
  if (!existing) return null;
  if (duplicate) throw new Error("Tên sản phẩm đã tồn tại.");

  const built = await buildProductPayload(input);
  try {
    const product = await Product.findByIdAndUpdate(
      id,
      {
        $set: built.payload,
        $unset: {
          recipeId: 1,
          recipeCode: 1,
          recipeName: 1,
          toppingIngredientId: 1,
          sizeId: 1,
        },
      },
      { returnDocument: "after", runValidators: true },
    );
    if (!product) {
      await rollbackPackagingMutations(built.packagingCreated);
    }
    return product;
  } catch (error) {
    await rollbackPackagingMutations(built.packagingCreated);
    throw error;
  }
}
