import { catalogStoreId, onlineFields, productScope, revisionFilter } from "@/lib/product-catalog";
import { DomainError } from "@/services/v2/errors";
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
  return priceIngredientUsage(items, new Map(
    ingredients.map((ingredient) => [String(ingredient._id), ingredient]),
  ));
}

type PriceSource = {
  _id: unknown;
  code: string;
  name: string;
  category: string;
  costUnit: string;
  averageUnitCost?: number;
  hasCostWarning?: boolean;
};

function priceIngredientUsage(
  items: ProductOnboardingInput["ingredientItems"],
  ingredientsById: Map<string, PriceSource>,
) {
  const resolvedItems = items.map((item) => {
    const ingredient = ingredientsById.get(String(item.ingredientId));
    if (!ingredient || ingredient.category === "Bao bì") {
      throw new Error("Có thành phần không tồn tại hoặc đã ngừng kích hoạt.");
    }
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
    hasCostWarning: resolvedItems.some(item =>
      item.unitCost <= 0 || ingredientsById.get(String(item.ingredientId))?.hasCostWarning,
    ),
    ingredientItems: resolvedItems,
    milkCost: resolvedItems.reduce((sum, item) => sum + item.amount, 0) - toppingCost,
    toppingItems,
    toppingCost,
  };
}

function composedProductCosts(
  sellingPrice: number,
  usage: ReturnType<typeof priceIngredientUsage>,
  packagingItems: Array<{ unitCost: number; amount: number }>,
  costEstimateNote?: string,
) {
  const packagingCost = packagingItems.reduce(
    (total, item) => total + item.amount,
    0,
  );
  const costs = calculateOnboardingProductCost({
    milkCost: usage.milkCost,
    toppingCost: usage.toppingCost,
    packagingCost,
    ...productCostRates,
  });
  const toppingGrams = usage.toppingItems.reduce((total, item) => {
    try {
      return total + convertQuantity(item.quantity, item.unit, "g");
    } catch {
      return total;
    }
  }, 0);
  return {
    toppingName: usage.toppingItems
      .map((item) => item.itemName)
      .join(", "),
    toppingGrams,
    ingredientItems: usage.ingredientItems,
    milkCost: usage.milkCost,
    recipeCost: usage.milkCost,
    toppingCost: usage.toppingCost,
    packagingCost,
    packagingItems,
    overheadCost: costs.overheadCost,
    variableCost: costs.variableCost,
    allocatedFixedCost: productCostRates.allocatedFixedCost,
    fullCost: costs.fullCost,
    hasCostWarning:
      Boolean(costEstimateNote) ||
      usage.hasCostWarning ||
      packagingItems.some((item) => item.unitCost <= 0) ||
      costs.fullCost >= sellingPrice,
  };
}

type SavedFormula = {
  _id: string;
  code: string;
  revision?: number;
  costEstimateNote?: string;
  ingredientItems: ProductOnboardingInput["ingredientItems"];
  packagingItems: Array<{ ingredientId?: string; quantity: number; unitCost: number; amount: number }>;
  sellingPrice: number;
};

// Reprice only the saved formula. Never recreate opening purchases or rewrite online fields.
export async function refreshComposedCosts(filter: Record<string, unknown>) {
  const products = await Product.find({ ...filter, productMode: "composed" })
    .select("code revision ingredientItems packagingItems sellingPrice costEstimateNote")
    .lean() as SavedFormula[];
  const skipped: Array<{ code: string; reason: string }> = [];
  if (!products.length) return { found: 0, updated: 0, skipped };
  const ids = products.flatMap(product =>
    [...product.ingredientItems, ...product.packagingItems].map(line => line.ingredientId).filter(Boolean),
  );
  const sources = await Ingredient.find({ _id: { $in: ids } })
    .select("code name category costUnit averageUnitCost hasCostWarning").lean();
  const byId = new Map<string, PriceSource>(sources.map(item => [String(item._id), item]));
  const updates = [];
  for (const product of products) {
    try {
      const usage = priceIngredientUsage(product.ingredientItems, byId);
      const packaging = product.packagingItems.map(item => {
        const source = byId.get(String(item.ingredientId));
        if (!source) return item;
        const unitCost = Number(source.averageUnitCost ?? 0);
        return { ...item, ingredientName: source.name, costUnit: source.costUnit,
          unitCost, amount: unitCost * item.quantity };
      });
      const costs = composedProductCosts(product.sellingPrice, usage, packaging, product.costEstimateNote);
      updates.push({ updateOne: {
        filter: { _id: product._id, ...revisionFilter(product.revision) },
        update: { $set: costs, $unset: { extraCost: 1, milkMl: 1 } },
      } });
    } catch (error) {
      skipped.push({ code: product.code, reason: error instanceof Error ? error.message : "Kiểm tra công thức" });
      updates.push({ updateOne: {
        filter: { _id: product._id, ...revisionFilter(product.revision) },
        update: { $set: { hasCostWarning: true } },
      } });
    }
  }
  await Product.bulkWrite(updates);
  return { found: products.length, updated: updates.length - skipped.length, skipped };
}

async function buildProductPayload(input: ProductOnboardingInput) {
  const shared = {
    name: input.name,
    sellingPrice: input.sellingPrice,
    note: input.note,
    isActive: input.isActive,
    storeId: catalogStoreId(),
    ...(input.online ? onlineFields(input.online) : {}),
  };
  // Price and presentation edits must preserve any legacy recipe and its costs.
  if (input.deferCost) {
    return {
      payload: {
        ...shared,
        groupName: await canonicalProductGroupName(input.groupName),
        hasCostWarning: true,
      },
      packagingCreated: [],
    };
  }
  const [usage, groupName] = await Promise.all([
    resolveIngredientUsage(input.ingredientItems),
    canonicalProductGroupName(input.groupName),
  ]);
  let packagingResult: Awaited<ReturnType<typeof resolvePackaging>> | null =
    null;
  try {
    packagingResult = await resolvePackaging(input.packagingItems);
    return {
      payload: {
        ...shared,
        groupName,
        productMode: "composed",
        costEstimateNote: input.costEstimateNote,
        ...composedProductCosts(input.sellingPrice, usage, packagingResult.items, input.costEstimateNote),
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
      Product.find(productScope()).sort({ createdAt: -1 }).lean(),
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
  const groupNames = new Set<string>();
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
    ...productScope(),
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
    Product.findOne({ _id: id, ...productScope() }).select("_id revision productMode costEstimateNote").lean(),
    Product.exists({
      ...productScope(),
      _id: { $ne: id },
      name: new RegExp(`^${escapeRegExp(input.name)}$`, "i"),
    }),
  ]);
  if (!existing) return null;
  const conflict = new DomainError("Sản phẩm vừa thay đổi. Tải lại danh mục trước khi lưu.", 409);
  if ((existing.revision ?? 0) !== (input.expectedRevision ?? 0)) throw conflict;
  if (input.deferCost && existing.productMode === "composed") {
    throw new DomainError("Hãy giữ công thức của sản phẩm đã tính giá vốn.");
  }
  if (duplicate) throw new Error("Tên sản phẩm đã tồn tại.");

  const built = await buildProductPayload({
    ...input, costEstimateNote: input.costEstimateNote ?? existing.costEstimateNote,
  });
  try {
    const product = await Product.findOneAndUpdate(
      { _id: id, ...productScope(), ...revisionFilter(input.expectedRevision) },
      {
        $set: built.payload,
        $inc: { revision: 1 },
        $unset: input.deferCost ? {} : {
          recipeId: 1,
          recipeCode: 1,
          recipeName: 1,
          toppingIngredientId: 1,
          sizeId: 1,
          milkMl: 1,
          extraCost: 1,
        },
      },
      { returnDocument: "after", runValidators: true },
    );
    if (!product) throw conflict;
    return product;
  } catch (error) {
    await rollbackPackagingMutations(built.packagingCreated);
    throw error;
  }
}
