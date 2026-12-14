import { connectMongo } from "@/lib/mongodb";
import {
  applySellingFixedCost,
  calculateIngredientCostWithUnits,
  calculateProductCost,
  calculatePurchasePricing,
} from "@/lib/calculations/costing";
import {
  calculatePreparationBatchCost,
  type PreparationBatchType,
} from "@/lib/calculations/preparation-batch";
import {
  normalizePurchaseUnit,
  summarizePurchases,
  type PurchaseQuantityRecord,
} from "@/lib/calculations/purchases";
import {
  resourceModels,
  resourceSearchFields,
} from "@/lib/resource-registry";
import { resolveSettingValue, sellingCostSettingKeys, sellingFixedCostPerCup } from "@/lib/settings";
import { expenseSourceId } from "@/lib/finance-sources";
import { businessExpenseFilter, expenseLogFilter } from "@/lib/finance";
import {
  DEFAULT_LEGACY_PURCHASE_FUNDING_SOURCE,
  type PurchaseFundingSource,
} from "@/lib/purchase-funding";
import {
  DEFAULT_NEW_EXPENSE_PAYMENT_STATUS,
  isExpensePaid,
} from "@/lib/expense-payment-status";
import {
  MILK_STERILIZATION_EXPENSE_CATEGORY,
  milkSterilizationDescription,
} from "@/lib/expense-categories";
import {
  calculateMilkPurchaseCost,
  isFreshMilkIngredient,
} from "@/lib/milk-sterilization";
import { vietnamDateKey, vietnamDayBoundary } from "@/lib/vietnam-date";
import type { ResourceName } from "@/lib/validators/resources";
import { Ingredient } from "@/models/Ingredient";
import { Equipment } from "@/models/Equipment";
import { Expense } from "@/models/Expense";
import { MilkBatch } from "@/models/MilkBatch";
import { Product } from "@/models/Product";
import { Purchase } from "@/models/Purchase";
import { Setting } from "@/models/Setting";
import { ProductSize } from "@/models/Size";
import {
  ingredientCodePrefix,
  nextIngredientCode,
  type IngredientCategory,
} from "@/lib/ingredient-code";
import { recalculateComposedProductCosts } from "@/services/product-onboarding.service";

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

type PurchaseCommonInput = {
  purchaseDate: Date;
  packageCount: number;
  totalAmount?: number;
  actualPackagePrice?: number;
  fundingSource?: PurchaseFundingSource;
  sterilizationOutsourcedLiters?: number;
  sterilizationUnitPrice?: number;
  sterilizationProvider?: string;
  supplier?: string;
  note?: string;
};

type PurchaseInput = PurchaseCommonInput &
  (
    | { source: "existing"; ingredientId: string }
    | {
        source: "new";
        itemName: string;
        category: IngredientCategory;
        purchaseUnit: string;
        packageQuantity: number;
        costUnit: string;
        saveToCatalog: boolean;
      }
  );

type EquipmentInput = {
  purchaseDate: Date;
  name: string;
  category?: string;
  quantity: number;
  unitPrice: number;
  fundingSource?: PurchaseFundingSource;
  residualValue?: number;
  usefulLifeMonths?: number;
  isActive?: boolean;
  note?: string;
};

type ProductInput = {
  toppingIngredientId: string;
  sizeId: string;
  toppingGrams: number;
  isActive?: boolean;
};

async function createIngredient(payload: Record<string, unknown>) {
  const category = payload.category as IngredientCategory;
  const prefix = ingredientCodePrefix(category);
  const matchingCode = new RegExp(`^${prefix}-?\\d+$`, "i");

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const records = await Ingredient.find({ code: matchingCode })
      .select("code")
      .lean();
    const code = nextIngredientCode(
      category,
      records.map((record) => record.code),
    );

    try {
      return await Ingredient.create({ ...payload, code });
    } catch (error) {
      const mongoError = error as {
        code?: number;
        keyPattern?: Record<string, number>;
      };
      const isCodeCollision =
        mongoError.code === 11000 && Boolean(mongoError.keyPattern?.code);
      if (!isCodeCollision || attempt === 4) throw error;
    }
  }

  throw new Error("Không thể tạo mã hàng hóa. Vui lòng thử lại.");
}

type BatchInput = {
  name: string;
  batchType?: PreparationBatchType;
  outputQuantity?: number;
  outputUnit?: string;
  actualLiters?: number;
  cookingHours: number;
  ingredients: Array<{
    ingredientId: string;
    quantity: number;
    unit?: string;
    note?: string;
  }>;
  note?: string;
};

async function nextBatchCode() {
  const records = await MilkBatch.find({ code: /^ME-\d+$/ })
    .select("code")
    .lean();
  const max = records.reduce((current, record) => {
    const number = Number(String(record.code).replace("ME-", ""));
    return Number.isFinite(number) ? Math.max(current, number) : current;
  }, 0);
  return `ME-${String(max + 1).padStart(3, "0")}`;
}

async function batchPayload(
  payload: BatchInput,
  code: string,
  editingId?: string,
) {
  const [ingredients, settings, duplicate] = await Promise.all([
    Ingredient.find({
      _id: {
        $in: payload.ingredients.map((item) => item.ingredientId),
      },
      isActive: true,
    }).lean(),
    Setting.find({
      key: {
        $in: [
          "cong_suat_bep_mac_dinh_kw",
          "gia_dien_d_kwh",
          "dien_khac_moi_me_d",
          "nuoc_ve_sinh_moi_me_d",
        ],
      },
    }).lean(),
    MilkBatch.exists({
      name: payload.name,
      ...(editingId ? { _id: { $ne: editingId } } : {}),
    }),
  ]);
  if (duplicate) throw new Error("Tên mẻ chuẩn bị đã tồn tại.");
  const ingredientsById = new Map(
    ingredients.map((ingredient) => [String(ingredient._id), ingredient]),
  );
  if (
    payload.ingredients.some(
      (item) => !ingredientsById.has(item.ingredientId),
    )
  ) {
    throw new Error(
      "Có nguyên liệu không tồn tại hoặc đã ngừng kích hoạt.",
    );
  }
  const resolvedIngredients = payload.ingredients.map((item) => {
    const ingredient = ingredientsById.get(item.ingredientId)!;
    const unitCost = Number(ingredient.averageUnitCost ?? 0);
    const costUnit = String(ingredient.costUnit ?? "").trim();
    const unit = String(item.unit ?? costUnit).trim();
    if (!costUnit || !unit) {
      throw new Error(`${ingredient.name} chưa có đơn vị tính hợp lệ.`);
    }
    return {
      ingredientId: ingredient._id,
      ingredientName: ingredient.name,
      quantity: item.quantity,
      unit,
      unitCost,
      amount: calculateIngredientCostWithUnits({
        quantity: item.quantity,
        quantityUnit: unit,
        unitCost,
        costUnit,
      }),
      note: item.note ?? "",
      costUnit,
    };
  });
  const settingsByKey = new Map(
    settings.map((setting) => [setting.key, Number(setting.value ?? 0)]),
  );
  const stoveKw = resolveSettingValue(
    settingsByKey,
    "cong_suat_bep_mac_dinh_kw",
  );
  const electricityPrice = resolveSettingValue(
    settingsByKey,
    "gia_dien_d_kwh",
  );
  const otherElectricityCost = resolveSettingValue(
    settingsByKey,
    "dien_khac_moi_me_d",
  );
  const waterCleaningCost = resolveSettingValue(
    settingsByKey,
    "nuoc_ve_sinh_moi_me_d",
  );
  const electricityCost =
    payload.cookingHours * stoveKw * electricityPrice +
    otherElectricityCost;
  const batchType = payload.batchType ?? "milk_base";
  const outputQuantity =
    Number(payload.outputQuantity ?? 0) || Number(payload.actualLiters ?? 0);
  const outputUnit =
    payload.outputUnit || (payload.actualLiters != null ? "lít" : "");
  if (!outputUnit) throw new Error("Chưa chọn đơn vị thành phẩm.");
  const costs = calculatePreparationBatchCost({
    batchType,
    outputQuantity,
    outputUnit,
    ingredients: resolvedIngredients.map((item) => ({
      quantity: item.quantity,
      unit: item.unit,
      unitCost: item.unitCost,
      costUnit: item.costUnit,
    })),
    electricityCost,
    waterCleaningCost,
  });

  return {
    code,
    name: payload.name,
    batchType,
    outputQuantity,
    outputUnit,
    outputBaseQuantity: costs.outputBaseQuantity,
    outputBaseUnit: costs.outputBaseUnit,
    costPerBaseUnit: costs.costPerBaseUnit,
    actualLiters: costs.actualLiters,
    cookingHours: payload.cookingHours,
    stoveKw,
    electricityPrice,
    otherElectricityCost,
    waterCleaningCost,
    ingredientCost: costs.ingredientCost,
    electricityCost,
    totalCost: costs.totalCost,
    costPerLiter: costs.costPerLiter,
    costPerMl: costs.costPerMl,
    ingredients: resolvedIngredients,
    note: payload.note ?? "",
  };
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

async function productPayload(
  payload: ProductInput,
  code: string,
  editingId?: string,
) {
  // Sequential operations also work when this calculation runs in a transaction.
  const topping = await Ingredient.findOne({
      _id: payload.toppingIngredientId,
      category: "Topping",
      isActive: true,
    }).lean();
  const size = await ProductSize.findOne({
      _id: payload.sizeId,
      isActive: true,
    }).lean();
  const batch = await MilkBatch.findOne()
      .sort({ cookedAt: -1, createdAt: -1 })
      .lean();
  const settings = await Setting.find({ key: { $in: sellingCostSettingKeys } }).lean();
  if (!topping) {
    throw new Error("Topping không tồn tại hoặc đã ngừng kích hoạt.");
  }
  if (!size) {
    throw new Error("Size không tồn tại hoặc đã ngừng kích hoạt.");
  }
  const packaging = await Ingredient.find({
    name: {
      $in: [
        size.cupSetName,
        "Ống hút",
        "Muỗng",
        "Túi mang đi",
      ],
    },
    isActive: true,
  }).lean();
  const duplicate = await Product.exists({
    toppingIngredientId: topping._id,
    sizeId: size._id,
    ...(editingId ? { _id: { $ne: editingId } } : {}),
  });
  if (duplicate) {
    throw new Error("Sản phẩm với topping và size này đã tồn tại.");
  }
  const settingsByKey = new Map(
    settings.map((setting) => [setting.key, Number(setting.value ?? 0)]),
  );
  const allocatedFixedCost = sellingFixedCostPerCup(settingsByKey);
  const milkCost = Number(size.milkMl ?? 0) * Number(batch?.costPerMl ?? 0);
  const toppingCost = calculateIngredientCostWithUnits({
    quantity: payload.toppingGrams,
    quantityUnit: "g",
    unitCost: Number(topping.averageUnitCost ?? 0),
    costUnit: String(topping.costUnit ?? "g"),
  });
  const packagingCost = packaging.reduce(
    (total, item) => total + Number(item.averageUnitCost ?? 0),
    0,
  );
  const costs = calculateProductCost({
    milkCost,
    toppingCost,
    packagingCost,
    overheadRate: resolveSettingValue(
      settingsByKey,
      "overhead_bien_doi",
    ),
    allocatedFixedCost,
  });

  return {
    code,
    name: `${topping.name} - ${size.name}`,
    toppingIngredientId: topping._id,
    sizeId: size._id,
    milkBatchId: batch?._id ?? null,
    milkBatchCode: batch?.code ?? "",
    milkBatchName: batch?.name ?? "",
    toppingName: topping.name,
    sizeName: size.name,
    toppingGrams: payload.toppingGrams,
    sellingPrice: size.sellingPrice,
    milkMl: size.milkMl,
    milkCost,
    toppingCost,
    packagingCost,
    overheadCost: costs.overheadCost,
    variableCost: costs.variableCost,
    allocatedFixedCost,
    fullCost: costs.fullCost,
    hasCostWarning:
      costs.fullCost > Number(size.sellingPrice ?? 0) * 2,
    isActive: payload.isActive ?? true,
  };
}

function equipmentPayload(payload: EquipmentInput, code: string) {
  const totalAmount = payload.quantity * payload.unitPrice;
  const isActive = payload.isActive ?? true;
  const residualValue = payload.residualValue ?? 0;
  const monthlyDepreciation =
    isActive && payload.usefulLifeMonths
      ? Math.max(0, totalAmount - residualValue) / payload.usefulLifeMonths
      : 0;
  return {
    ...payload,
    code,
    totalAmount,
    fundingSource:
      payload.fundingSource ?? DEFAULT_LEGACY_PURCHASE_FUNDING_SOURCE,
    residualValue,
    monthlyDepreciation,
    isActive,
    status: isActive ? "using" : "disposed",
  };
}

async function nextEquipmentCode() {
  const records = await Equipment.find({ code: /^TS-\d+$/ })
    .select("code")
    .lean();
  const max = records.reduce((current, record) => {
    const number = Number(String(record.code).replace("TS-", ""));
    return Number.isFinite(number) ? Math.max(current, number) : current;
  }, 0);
  return `TS-${String(max + 1).padStart(3, "0")}`;
}

async function purchasePayload(payload: PurchaseInput) {
  const existingIngredient =
    payload.source === "existing"
      ? await Ingredient.findById(payload.ingredientId).lean()
      : null;
  if (payload.source === "existing" && !existingIngredient) {
    throw new Error(
      "Hàng hóa đã chọn không còn tồn tại. Hãy tải lại danh mục và chọn lại.",
    );
  }
  if (existingIngredient && !existingIngredient.isActive) {
    throw new Error("Hàng hóa đã ngừng kích hoạt nên không thể nhập thêm.");
  }

  const packageQuantity = Number(
    existingIngredient?.packageQuantity ??
      (payload.source === "new" ? payload.packageQuantity : 1),
  );
  const referencePackagePrice = Number(
    existingIngredient?.referencePackagePrice ?? 0,
  );
  const { actualPackagePrice, totalAmount } = calculatePurchasePricing({
    packageCount: payload.packageCount,
    referencePackagePrice,
    actualPackagePrice: payload.actualPackagePrice,
    totalAmount: payload.totalAmount,
  });
  const convertedQuantity = payload.packageCount * packageQuantity;
  const item = existingIngredient ?? {
    name: payload.source === "new" ? payload.itemName : "",
    category: payload.source === "new" ? payload.category : "Khác",
    purchaseUnit: payload.source === "new" ? payload.purchaseUnit : "",
    packageQuantity,
    costUnit: payload.source === "new" ? payload.costUnit : "",
  };
  const isFreshMilk = isFreshMilkIngredient(item);
  const milkCost = calculateMilkPurchaseCost({
    goodsAmount: totalAmount,
    totalLiters: convertedQuantity,
    outsourcedLiters: isFreshMilk
      ? payload.sterilizationOutsourcedLiters
      : 0,
    sterilizationUnitPrice: payload.sterilizationUnitPrice,
  });
  const sterilizationProvider = isFreshMilk
    ? String(payload.sterilizationProvider ?? "").trim()
    : "";
  if (milkCost.outsourcedLiters > 0 && !sterilizationProvider) {
    throw new Error("Vui lòng nhập bên nhận tiệt trùng sữa.");
  }

  let ingredient = existingIngredient;
  let createdIngredientId = "";
  if (payload.source === "new" && payload.saveToCatalog) {
    const duplicate = await Ingredient.exists({
      name: new RegExp(`^${escapeRegExp(payload.itemName)}$`, "i"),
    });
    if (duplicate) {
      throw new Error(
        `Hàng hóa “${payload.itemName}” đã có trong danh sách. Hãy chọn hàng có sẵn.`,
      );
    }
    ingredient = await createIngredient({
      name: payload.itemName,
      category: payload.category,
      purchaseUnit: payload.purchaseUnit,
      packageQuantity,
      costUnit: payload.costUnit,
      referencePackagePrice: actualPackagePrice,
      averageUnitCost:
        packageQuantity > 0 ? actualPackagePrice / packageQuantity : 0,
      isActive: true,
      note: "Tạo nhanh khi nhập hàng",
    });
    createdIngredientId = String(ingredient._id);
  }

  return { resolved: {
    purchaseDate: payload.purchaseDate,
    ingredientId: ingredient?._id,
    itemCode: ingredient?.code ?? "MUA-LE",
    itemName: ingredient?.name ?? item.name,
    category: ingredient?.category ?? item.category,
    purchaseUnit: ingredient?.purchaseUnit ?? item.purchaseUnit,
    packageCount: payload.packageCount,
    packageQuantity,
    costUnit: ingredient?.costUnit ?? item.costUnit,
    referencePackagePrice,
    actualPackagePrice,
    convertedQuantity,
    totalAmount,
    sterilizationOutsourcedLiters: milkCost.outsourcedLiters,
    sterilizationSelfLiters: isFreshMilk
      ? milkCost.selfProcessedLiters
      : 0,
    sterilizationUnitPrice: isFreshMilk
      ? milkCost.sterilizationUnitPrice
      : 0,
    sterilizationCost: isFreshMilk ? milkCost.sterilizationCost : 0,
    sterilizationProvider,
    inventoryCostAmount: isFreshMilk
      ? milkCost.inventoryCostAmount
      : totalAmount,
    landedUnitCost: isFreshMilk
      ? milkCost.landedUnitCost
      : convertedQuantity > 0
        ? totalAmount / convertedQuantity
        : 0,
    fundingSource:
      payload.fundingSource ?? DEFAULT_LEGACY_PURCHASE_FUNDING_SOURCE,
    supplier: payload.supplier ?? "",
    note: payload.note ?? "",
  }, createdIngredientId };
}

type ResolvedPurchase = Awaited<ReturnType<typeof purchasePayload>>["resolved"];

async function linkedSterilizationExpense(purchase: {
  _id: unknown;
  sterilizationExpenseId?: unknown;
}) {
  return Expense.findOne({
    ...businessExpenseFilter,
    $or: [
      ...(purchase.sterilizationExpenseId
        ? [{ _id: purchase.sterilizationExpenseId }]
        : []),
      { sourcePurchaseId: purchase._id },
    ],
  });
}

function paidSterilizationChanged(
  expense: {
    expenseDate?: Date;
    milkLiters?: number;
    milkUnitPrice?: number;
    amount?: number;
    provider?: string;
    fundingSource?: string;
  },
  purchase: ResolvedPurchase,
) {
  return (
    new Date(expense.expenseDate ?? 0).getTime() !==
      new Date(purchase.purchaseDate).getTime() ||
    Number(expense.milkLiters ?? 0) !==
      Number(purchase.sterilizationOutsourcedLiters) ||
    Number(expense.milkUnitPrice ?? 0) !==
      Number(purchase.sterilizationUnitPrice) ||
    Number(expense.amount ?? 0) !== Number(purchase.sterilizationCost) ||
    String(expense.provider ?? "") !== purchase.sterilizationProvider ||
    String(expense.fundingSource ?? "") !== String(purchase.fundingSource)
  );
}

async function assertSterilizationExpenseCanChange(
  existingPurchase: { _id: unknown; sterilizationExpenseId?: unknown },
  nextPurchase: ResolvedPurchase,
) {
  const expense = await linkedSterilizationExpense(existingPurchase);
  if (
    expense &&
    isExpensePaid(expense) &&
    paidSterilizationChanged(expense, nextPurchase)
  ) {
    throw new Error(
      "Chi phí tiệt trùng của lần nhập này đã thanh toán nên không thể thay đổi số lít, đơn giá, nhà cung cấp hoặc nguồn tiền.",
    );
  }
}

async function syncSterilizationExpense(purchase: {
  _id: unknown;
  purchaseDate: Date;
  itemCode?: string;
  itemName?: string;
  sterilizationExpenseId?: unknown;
  sterilizationOutsourcedLiters?: number;
  sterilizationUnitPrice?: number;
  sterilizationCost?: number;
  sterilizationProvider?: string;
  fundingSource?: PurchaseFundingSource;
}) {
  let expense = await linkedSterilizationExpense(purchase);
  const amount = Number(purchase.sterilizationCost ?? 0);

  if (amount <= 0) {
    if (expense && isExpensePaid(expense)) {
      throw new Error(
        "Không thể xóa chi phí tiệt trùng đã thanh toán khỏi lần nhập.",
      );
    }
    if (expense) await expense.deleteOne();
    await Purchase.findByIdAndUpdate(purchase._id, {
      $unset: { sterilizationExpenseId: 1 },
    });
    return null;
  }

  if (!expense) {
    const purchaseDateKey = vietnamDateKey(new Date(purchase.purchaseDate));
    const matchingLegacyExpenses = await Expense.find({
      ...businessExpenseFilter,
      category: MILK_STERILIZATION_EXPENSE_CATEGORY,
      sourcePurchaseId: { $exists: false },
      expenseDate: {
        $gte: vietnamDayBoundary(purchaseDateKey),
        $lte: vietnamDayBoundary(purchaseDateKey, true),
      },
      milkLiters: Number(purchase.sterilizationOutsourcedLiters ?? 0),
      milkUnitPrice: Number(purchase.sterilizationUnitPrice ?? 0),
      amount,
    }).limit(2);
    if (matchingLegacyExpenses.length === 1) {
      expense = matchingLegacyExpenses[0];
    }
  }

  if (expense && isExpensePaid(expense)) {
    await Expense.findByIdAndUpdate(expense._id, {
      $set: {
        financeSourceId: "milk-purchases",
        accountingTreatment: "inventory_cost",
        sourceType: "purchase_sterilization",
        sourcePurchaseId: purchase._id,
        provider: purchase.sterilizationProvider ?? expense.provider ?? "",
      },
    });
    await Purchase.findByIdAndUpdate(purchase._id, {
      $set: { sterilizationExpenseId: expense._id },
    });
    return expense;
  }

  const milkLiters = Number(purchase.sterilizationOutsourcedLiters ?? 0);
  const milkUnitPrice = Number(purchase.sterilizationUnitPrice ?? 0);
  const expensePayload = {
    financeSourceId: "milk-purchases",
    financeScope: "business",
    expenseDate: purchase.purchaseDate,
    category: MILK_STERILIZATION_EXPENSE_CATEGORY,
    description: `${purchase.itemName ?? "Sữa"} · ${milkSterilizationDescription(
      milkLiters,
      milkUnitPrice,
    )}`,
    milkLiters,
    milkUnitPrice,
    provider: purchase.sterilizationProvider ?? "",
    amount,
    accountingTreatment: "inventory_cost",
    sourceType: "purchase_sterilization",
    sourcePurchaseId: purchase._id,
    paymentStatus: DEFAULT_NEW_EXPENSE_PAYMENT_STATUS,
    fundingSource:
      purchase.fundingSource ?? DEFAULT_LEGACY_PURCHASE_FUNDING_SOURCE,
    isRecurring: false,
    note: `Tự động tạo từ phiếu nhập ${purchase.itemCode ?? "sữa"}`,
  } as const;
  const savedExpense = expense
    ? await Expense.findByIdAndUpdate(expense._id, expensePayload, {
        returnDocument: "after",
        runValidators: true,
      })
    : await Expense.create(expensePayload);
  if (savedExpense) {
    await Purchase.findByIdAndUpdate(purchase._id, {
      $set: { sterilizationExpenseId: savedExpense._id },
    });
  }
  return savedExpense;
}

type IngredientForPurchaseSummary = {
  _id: unknown;
  code?: unknown;
  category?: unknown;
  costUnit?: unknown;
};

type PurchaseForSummary = PurchaseQuantityRecord & {
  _id?: unknown;
  ingredientId?: unknown;
  itemCode?: unknown;
};

function groupPurchasesByIngredient(
  ingredients: IngredientForPurchaseSummary[],
  purchases: PurchaseForSummary[],
) {
  const ingredientIdByCode = new Map(
    ingredients.map((ingredient) => [
      String(ingredient.code ?? ""),
      String(ingredient._id),
    ]),
  );
  const ingredientIds = new Set(
    ingredients.map((ingredient) => String(ingredient._id)),
  );
  const grouped = new Map<string, PurchaseForSummary[]>();

  for (const purchase of purchases) {
    const linkedId = String(purchase.ingredientId ?? "");
    const ingredientId = ingredientIds.has(linkedId)
      ? linkedId
      : ingredientIdByCode.get(String(purchase.itemCode ?? ""));
    if (!ingredientId) continue;
    grouped.set(ingredientId, [
      ...(grouped.get(ingredientId) ?? []),
      purchase,
    ]);
  }

  return grouped;
}

export async function recalculateIngredientAverages(
  filter: Record<string, unknown> = {},
  options: {
    normalizePurchaseUnits?: boolean;
    reinterpretIncompatibleUnits?: boolean;
    recalculateProducts?: boolean;
  } = {},
) {
  await connectMongo();
  const ingredients = (await Ingredient.find(filter)
    .select("_id code category costUnit")
    .lean()) as IngredientForPurchaseSummary[];
  if (ingredients.length === 0) {
    return { found: 0, updated: 0, normalizedPurchases: 0 };
  }

  const ingredientIds = ingredients.map((ingredient) => ingredient._id);
  const ingredientCodes = ingredients
    .map((ingredient) => String(ingredient.code ?? ""))
    .filter(Boolean);
  const purchases = (await Purchase.find({
    $or: [
      { ingredientId: { $in: ingredientIds } },
      { itemCode: { $in: ingredientCodes } },
    ],
  })
    .select(
      "_id ingredientId itemCode packageCount packageQuantity costUnit convertedQuantity totalAmount inventoryCostAmount",
    )
    .lean()) as PurchaseForSummary[];
  const purchasesByIngredient = groupPurchasesByIngredient(
    ingredients,
    purchases,
  );
  const ingredientUpdates = [];
  const purchaseUpdates = [];

  for (const ingredient of ingredients) {
    const history =
      purchasesByIngredient.get(String(ingredient._id)) ?? [];
    const targetUnit =
      String(ingredient.costUnit ?? "").trim() ||
      String(history[0]?.costUnit ?? "").trim();
    const normalizedHistory =
      options.normalizePurchaseUnits && targetUnit
        ? history.map((purchase) => ({
            ...purchase,
            ...normalizePurchaseUnit(purchase, targetUnit, {
              reinterpretIncompatibleUnit:
                options.reinterpretIncompatibleUnits,
            }),
          }))
        : history;
    const summary = summarizePurchases(normalizedHistory, targetUnit);
    ingredientUpdates.push({
      updateOne: {
        filter: { _id: ingredient._id },
        update: { $set: { averageUnitCost: summary.averageUnitCost } },
      },
    });

    if (options.normalizePurchaseUnits && targetUnit) {
      for (const purchase of history) {
        if (String(purchase.costUnit ?? "").trim() === targetUnit) continue;
        purchaseUpdates.push({
          updateOne: {
            filter: { _id: purchase._id },
            update: {
              $set: normalizePurchaseUnit(purchase, targetUnit, {
                reinterpretIncompatibleUnit:
                  options.reinterpretIncompatibleUnits,
              }),
            },
          },
        });
      }
    }
  }

  if (purchaseUpdates.length > 0) {
    await Purchase.bulkWrite(purchaseUpdates, { ordered: false });
  }
  if (ingredientUpdates.length > 0) {
    await Ingredient.bulkWrite(ingredientUpdates, { ordered: false });
  }

  if (options.recalculateProducts !== false) {
    const toppingIds = ingredients.flatMap((ingredient) =>
      ingredient.category === "Topping" ? [ingredient._id] : [],
    );
    if (toppingIds.length > 0) {
      await recalculateProductCosts({
        toppingIngredientId: { $in: toppingIds },
      });
    }
  }

  return {
    found: ingredients.length,
    updated: ingredientUpdates.length,
    normalizedPurchases: purchaseUpdates.length,
  };
}

async function refreshIngredientAverage(
  ingredientId: unknown,
  itemCode?: string,
) {
  const ingredient =
    ingredientId != null
      ? await Ingredient.findById(ingredientId).select("_id").lean()
      : itemCode
        ? await Ingredient.findOne({ code: itemCode }).select("_id").lean()
        : null;
  if (!ingredient) return;
  await recalculateIngredientAverages(
    { _id: ingredient._id },
    { normalizePurchaseUnits: true },
  );
}

export async function recalculateProductCosts(
  filter: Record<string, unknown> = {},
) {
  await connectMongo();
  const products = await Product.find(filter)
    .select(
      "_id code toppingIngredientId sizeId toppingGrams isActive",
    )
    .lean();
  const updates = [];
  const skipped: Array<{ code: string; reason: string }> = [];

  for (const product of products) {
    if (!product.toppingIngredientId || !product.sizeId) {
      skipped.push({
        code: String(product.code),
        reason: "Thiếu liên kết topping hoặc size",
      });
      continue;
    }
    try {
      const payload = await productPayload(
        {
          toppingIngredientId: String(product.toppingIngredientId),
          sizeId: String(product.sizeId),
          toppingGrams: Number(product.toppingGrams ?? 0),
          isActive: product.isActive,
        },
        String(product.code),
        String(product._id),
      );
      updates.push({
        updateOne: {
          filter: { _id: product._id },
          update: { $set: payload },
        },
      });
    } catch (error) {
      skipped.push({
        code: String(product.code),
        reason:
          error instanceof Error ? error.message : "Không thể tính lại cost",
      });
    }
  }

  if (updates.length > 0) {
    await Product.bulkWrite(updates, { ordered: false });
  }
  return {
    found: products.length,
    updated: updates.length,
    skipped,
  };
}

export async function listResources(
  resource: ResourceName,
  options: {
    query?: string;
    limit?: number;
    from?: string;
    to?: string;
    includePersonalExpenses?: boolean;
    expenseLog?: boolean;
    financeSourceId?: string;
  } = {},
) {
  await connectMongo();
  const model = resourceModels[resource];
  const filter: Record<string, unknown> = resource === "expenses"
    ? { ...(options.includePersonalExpenses ? expenseLogFilter : businessExpenseFilter) }
    : {};
  if (resource === "expenses" && options.financeSourceId) filter.financeSourceId = options.financeSourceId;
  if (resource === "purchases" && (options.from || options.to)) {
    filter.purchaseDate = {
      ...(options.from ? { $gte: vietnamDayBoundary(options.from) } : {}),
      ...(options.to ? { $lte: vietnamDayBoundary(options.to, true) } : {}),
    };
  }
  const sort: Record<string, 1 | -1> =
    resource === "purchases"
      ? { purchaseDate: -1, createdAt: -1 }
      : resource === "divestments"
        ? { withdrawalDate: -1, createdAt: -1 }
        : options.expenseLog && resource === "expenses"
          ? { expenseDate: -1, createdAt: -1 }
          : { createdAt: -1 };
  if (options.query) {
    filter.$or = resourceSearchFields[resource].map((field) => ({
      [field]: { $regex: options.query, $options: "i" },
    }));
  }
  const queryOptions = { sort, limit: Math.min(options.limit ?? 250, 500), batchSize: 500 };
  if (resource === "products") {
    const [products, settings] = await Promise.all([
      Product.find(filter, null, queryOptions).lean(),
      Setting.find({ key: { $in: sellingCostSettingKeys } }).lean(),
    ]);
    const allocation = sellingFixedCostPerCup(new Map(settings.map(({ key, value }) => [key, Number(value)])));
    return products.map((product) => ({ ...product, ...applySellingFixedCost(product, allocation) }));
  }
  const query = model.find(filter, null, queryOptions);
  const records = await query.lean();
  if (resource === "expenses") {
    return (records as Array<Record<string, unknown>>).map((record) => ({
      ...record, financeSourceId: expenseSourceId(record),
    }));
  }
  if (resource === "purchases" && records.length > 0) {
    const purchases = records as Array<
      Record<string, unknown> & { _id: unknown; sterilizationExpenseId?: unknown }
    >;
    const purchaseIds = purchases.map((purchase) => purchase._id);
    const expenseIds = purchases
      .map((purchase) => purchase.sterilizationExpenseId)
      .filter(Boolean);
    const expenses = await Expense.find({
      ...businessExpenseFilter,
      $or: [
        { _id: { $in: expenseIds } },
        { sourcePurchaseId: { $in: purchaseIds } },
      ],
    })
      .select("_id sourcePurchaseId paymentStatus paidAt")
      .lean();
    const expensesByPurchase = new Map(
      expenses.map((expense) => [String(expense.sourcePurchaseId), expense]),
    );
    const expensesById = new Map(
      expenses.map((expense) => [String(expense._id), expense]),
    );
    return purchases.map((purchase) => {
      const expense =
        expensesById.get(String(purchase.sterilizationExpenseId ?? "")) ??
        expensesByPurchase.get(String(purchase._id));
      return {
        ...purchase,
        sterilizationPaymentStatus: expense?.paymentStatus,
        sterilizationPaidAt: expense?.paidAt,
      };
    });
  }
  if (resource !== "ingredients" || records.length === 0) return records;

  const ingredients = records as Array<
    Record<string, unknown> & { _id: unknown; code?: unknown }
  >;
  const ingredientIds = ingredients.map((ingredient) => ingredient._id);
  const ingredientCodes = ingredients
    .map((ingredient) => String(ingredient.code ?? ""))
    .filter(Boolean);
  const purchases = (await Purchase.find({
    $or: [
      { ingredientId: { $in: ingredientIds } },
      { itemCode: { $in: ingredientCodes } },
    ],
  })
    .batchSize(500)
    .select(
      "ingredientId itemCode packageCount costUnit convertedQuantity totalAmount inventoryCostAmount",
    )
    .lean()) as PurchaseForSummary[];
  const purchasesByIngredient = groupPurchasesByIngredient(
    ingredients,
    purchases,
  );
  const emptyTotals = () => ({
    totalPurchasedPackages: 0,
    totalPurchasedQuantity: 0,
    totalPurchasedAmount: 0,
  });

  return ingredients.map((ingredient) => ({
    ...ingredient,
    ...(purchasesByIngredient.has(String(ingredient._id))
      ? summarizePurchases(
          purchasesByIngredient.get(String(ingredient._id)) ?? [],
          String(ingredient.costUnit ?? "").trim() ||
            String(
              purchasesByIngredient.get(String(ingredient._id))?.[0]
                ?.costUnit ?? "",
            ).trim(),
        )
      : emptyTotals()),
  }));
}

export async function createResource(
  resource: ResourceName,
  payload: Record<string, unknown>,
  options: { inTransaction?: boolean } = {},
) {
  await connectMongo();
  if (resource === "purchases") {
    const prepared = await purchasePayload(payload as PurchaseInput);
    let purchase: InstanceType<typeof Purchase> | null = null;
    try {
      purchase = await Purchase.create(prepared.resolved);
      await syncSterilizationExpense(purchase);
      await refreshIngredientAverage(
        prepared.resolved.ingredientId,
        prepared.resolved.itemCode,
      );
      return Purchase.findById(purchase._id);
    } catch (error) {
      // The caller rolls back the whole bill, including newly created ingredients.
      if (options.inTransaction) throw error;
      if (purchase) {
        const linkedExpense = await Expense.findOne({
          ...businessExpenseFilter,
          sourcePurchaseId: purchase._id,
        });
        const purchaseCreatedAt = new Date(
          purchase.get("createdAt") ?? purchase.purchaseDate,
        ).getTime();
        const expenseCreatedAt = linkedExpense
          ? new Date(linkedExpense.get("createdAt") ?? 0).getTime()
          : 0;
        if (linkedExpense && expenseCreatedAt >= purchaseCreatedAt) {
          await linkedExpense.deleteOne();
        } else if (linkedExpense) {
          await Expense.findByIdAndUpdate(linkedExpense._id, {
            $set: {
              sourceType: "manual",
              accountingTreatment: "operating_expense",
            },
            $unset: { sourcePurchaseId: 1 },
          });
        }
        await Purchase.findByIdAndDelete(purchase._id);
      }
      if (prepared.createdIngredientId) {
        await Ingredient.findByIdAndDelete(prepared.createdIngredientId);
      }
      throw error;
    }
  }
  if (resource === "products") {
    const code = await nextProductCode();
    return Product.create(
      await productPayload(payload as ProductInput, code),
    );
  }
  if (resource === "batches") {
    const code = await nextBatchCode();
    const batch = await MilkBatch.create(
      await batchPayload(payload as BatchInput, code),
    );
    await recalculateProductCosts();
    return batch;
  }
  if (resource === "equipment") {
    const code = await nextEquipmentCode();
    return Equipment.create(
      equipmentPayload(payload as EquipmentInput, code),
    );
  }
  if (resource === "ingredients") {
    return createIngredient(payload);
  }
  if (resource === "expenses") {
    const { paidAt, ...fields } = payload;
    return Expense.create({
      ...fields,
      ...(fields.paymentStatus === "paid" ? { paidAt: paidAt ?? fields.expenseDate } : {}),
    });
  }
  return resourceModels[resource].create(payload);
}

export async function updateResource(
  resource: ResourceName,
  id: string,
  payload: Record<string, unknown>,
  includePersonalExpenses = false,
) {
  await connectMongo();
  if (resource === "purchases") {
    const existing = await Purchase.findById(id).lean();
    if (!existing) return null;
    const prepared = await purchasePayload(payload as PurchaseInput);
    let purchaseUpdated = false;
    try {
      await assertSterilizationExpenseCanChange(existing, prepared.resolved);
      const purchase = await Purchase.findByIdAndUpdate(
        id,
        prepared.resolved,
        {
          returnDocument: "after",
          runValidators: true,
        },
      );
      if (!purchase) {
        if (prepared.createdIngredientId) {
          await Ingredient.findByIdAndDelete(prepared.createdIngredientId);
        }
        return null;
      }
      purchaseUpdated = true;
      await syncSterilizationExpense(purchase);
      await Promise.all([
        refreshIngredientAverage(
          prepared.resolved.ingredientId,
          prepared.resolved.itemCode,
        ),
        String(existing.ingredientId ?? "") !==
        String(prepared.resolved.ingredientId)
          ? refreshIngredientAverage(existing.ingredientId, existing.itemCode)
          : null,
      ]);
      return Purchase.findById(id);
    } catch (error) {
      if (prepared.createdIngredientId && !purchaseUpdated) {
        await Ingredient.findByIdAndDelete(prepared.createdIngredientId);
      }
      throw error;
    }
  }
  if (resource === "products") {
    const existing = await Product.findById(id).select("code").lean();
    if (!existing) return null;
    return Product.findByIdAndUpdate(
      id,
      await productPayload(payload as ProductInput, existing.code, id),
      { returnDocument: "after", runValidators: true },
    );
  }
  if (resource === "batches") {
    const existing = await MilkBatch.findById(id).select("code").lean();
    if (!existing) return null;
    const batch = await MilkBatch.findByIdAndUpdate(
      id,
      await batchPayload(payload as BatchInput, existing.code, id),
      { returnDocument: "after", runValidators: true },
    );
    await Promise.all([
      recalculateProductCosts(),
      recalculateComposedProductCosts(id),
    ]);
    return batch;
  }
  if (resource === "equipment") {
    const existing = await Equipment.findById(id).select("code").lean();
    if (!existing) return null;
    return Equipment.findByIdAndUpdate(
      id,
      equipmentPayload(payload as EquipmentInput, existing.code),
      { returnDocument: "after", runValidators: true },
    );
  }
  if (resource === "ingredients") {
    const existing = await Ingredient.findById(id)
      .select("_id code")
      .lean();
    if (!existing) return null;
    const ingredientPayload = { ...payload };
    delete ingredientPayload.code;
    const targetUnit = String(ingredientPayload.costUnit ?? "").trim();
    const purchaseHistory = (await Purchase.find({
      $or: [
        { ingredientId: existing._id },
        { itemCode: existing.code },
      ],
    })
      .select("costUnit convertedQuantity")
      .lean()) as PurchaseForSummary[];
    if (purchaseHistory.length > 0 && !targetUnit) {
      throw new Error(
        "Không thể bỏ đơn vị cost khi hàng hóa đã có lịch sử nhập.",
      );
    }
    for (const purchase of purchaseHistory) {
      normalizePurchaseUnit(purchase, targetUnit, {
        reinterpretIncompatibleUnit: true,
      });
    }

    const ingredient = await Ingredient.findByIdAndUpdate(
      id,
      ingredientPayload,
      {
        returnDocument: "after",
        runValidators: true,
      },
    );
    if (ingredient) {
      await recalculateIngredientAverages(
        { _id: ingredient._id },
        {
          normalizePurchaseUnits: true,
          reinterpretIncompatibleUnits: true,
        },
      );
      return Ingredient.findById(ingredient._id);
    }
    return ingredient;
  }
  if (resource === "sizes") {
    const size = await ProductSize.findByIdAndUpdate(id, payload, {
      returnDocument: "after",
      runValidators: true,
    });
    if (size) await recalculateProductCosts({ sizeId: size._id });
    return size;
  }
  if (resource === "expenses") {
    const filter = {
      ...(includePersonalExpenses ? expenseLogFilter : businessExpenseFilter),
      _id: id,
    };
    const existing = await Expense.findOne(filter).lean();
    if (!existing) return null;
    const movingToPersonal = payload.financeScope === "personal" || payload.financeScope === "family";
    const standaloneExpense = {
      sourceType: { $ne: "purchase_sterilization" },
      sourcePurchaseId: null,
      paymentId: null,
      accountingTreatment: { $ne: "inventory_cost" },
      category: { $ne: MILK_STERILIZATION_EXPENSE_CATEGORY },
    };
    const isPurchaseSterilization =
      existing.sourceType === "purchase_sterilization" &&
      Boolean(existing.sourcePurchaseId);
    if (
      existing.paymentId &&
      payload.paymentStatus === "unpaid"
    ) {
      throw new Error(
        "Khoản này đã nằm trong một lần thanh toán cuối tuần nên không thể chuyển lại thành Chưa thanh toán.",
      );
    }
    const { paidAt, ...expenseFields } = payload;
    const editablePayload = isPurchaseSterilization
      ? {
          ...expenseFields,
          financeSourceId: "milk-purchases",
          financeScope: "business",
          category: existing.category,
          description: existing.description,
          milkLiters: existing.milkLiters,
          milkUnitPrice: existing.milkUnitPrice,
          provider: existing.provider,
          amount: existing.amount,
          accountingTreatment: existing.accountingTreatment,
          sourceType: existing.sourceType,
          sourcePurchaseId: existing.sourcePurchaseId,
          isRecurring: false,
        }
      : expenseFields;
    const keepsMilkDetails =
      editablePayload.milkLiters !== undefined &&
      editablePayload.milkUnitPrice !== undefined;
    const paymentStatus = (editablePayload as Record<string, unknown>)
      .paymentStatus;
    const paymentUpdate =
      paymentStatus === "paid"
        ? { paidAt: existing.paymentId
          ? (existing.paidAt ?? existing.expenseDate)
          : (paidAt ?? existing.paidAt ?? (isExpensePaid(existing) ? existing.expenseDate : new Date())) }
        : paymentStatus === "unpaid"
          ? null
          : undefined;
    const updated = await Expense.findOneAndUpdate(
      { ...filter, ...(movingToPersonal ? standaloneExpense : {}) },
      keepsMilkDetails
        ? {
            $set: {
              ...editablePayload,
              ...(paymentUpdate ? paymentUpdate : {}),
            },
            ...(!paymentUpdate && paymentStatus === "unpaid"
              ? { $unset: { paidAt: 1, paymentId: 1 } }
              : {}),
          }
        : {
            $set: {
              ...editablePayload,
              ...(paymentUpdate ? paymentUpdate : {}),
            },
            $unset: {
              milkLiters: 1,
              milkUnitPrice: 1,
              ...(!paymentUpdate && paymentStatus === "unpaid"
                ? { paidAt: 1, paymentId: 1 }
                : {}),
            },
          },
      { returnDocument: "after", runValidators: true },
    );
    if (movingToPersonal && !updated) {
      throw new Error("Chỉ có thể chuyển chi phí độc lập sang Cá nhân.");
    }
    return updated;
  }
  return resourceModels[resource].findByIdAndUpdate(id, payload, {
    returnDocument: "after",
    runValidators: true,
  });
}

export async function deleteResource(
  resource: ResourceName,
  id: string,
  includePersonalExpenses = false,
) {
  await connectMongo();
  if (resource === "purchases") {
    const existing = await Purchase.findById(id);
    if (!existing) return null;
    const expense = await linkedSterilizationExpense(existing);
    if (expense && isExpensePaid(expense)) {
      throw new Error(
        "Không thể xóa lần nhập vì chi phí tiệt trùng đã được thanh toán.",
      );
    }
    if (expense) await expense.deleteOne();
    const purchase = await Purchase.findByIdAndDelete(id);
    if (purchase?.ingredientId) {
      await refreshIngredientAverage(
        purchase.ingredientId,
        purchase.itemCode,
      );
    }
    return purchase;
  }
  if (resource === "expenses") {
    const filter = {
      ...(includePersonalExpenses ? expenseLogFilter : businessExpenseFilter),
      _id: id,
    };
    const expense = await Expense.findOne(filter).lean();
    if (!expense) return null;
    if (expense.sourceType === "purchase_sterilization") {
      throw new Error(
        "Chi phí này được tạo từ phiếu nhập sữa. Hãy sửa hoặc xóa tại trang Nhập hàng.",
      );
    }
    if (expense.paymentId) {
      throw new Error("Khoản chi đã nằm trong phiếu thanh toán.");
    }
    return Expense.findOneAndDelete({ ...filter, paymentId: null });
  }
  if (resource === "batches") {
    const referencedProduct = await Product.findOne({
      productMode: "composed",
      $or: [{ milkBatchId: id }, { "toppingItems.batchId": id }],
    })
      .select("name")
      .lean();
    if (referencedProduct) {
      throw new Error(
        `Không thể xóa mẻ này vì sản phẩm “${referencedProduct.name}” đang sử dụng.`,
      );
    }
    const deleted = await MilkBatch.findByIdAndDelete(id);
    if (!deleted) return null;
    await recalculateProductCosts();
    return deleted;
  }
  const deleted = await resourceModels[resource].findByIdAndDelete(id);
  return deleted;
}
