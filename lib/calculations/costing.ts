import { convertQuantity } from "./units";

export const productCostRates = {
  overheadRate: 0,
  allocatedFixedCost: 0,
} as const;

export type CostInputs = {
  milkCost: number;
  toppingCost: number;
  packagingCost: number;
  overheadRate: number;
  allocatedFixedCost: number;
};

export function calculateProductCost(input: CostInputs) {
  const directCost = input.milkCost + input.toppingCost + input.packagingCost;
  const overheadCost = directCost * input.overheadRate;
  const variableCost = directCost + overheadCost;
  const fullCost = variableCost + input.allocatedFixedCost;
  return { directCost, overheadCost, variableCost, fullCost };
}

export function productProfit(product: {
  sellingPrice: number;
  fullCost?: number | null;
  productMode?: string;
}) {
  const price = product.sellingPrice;
  const cost = product.fullCost == null || (!product.fullCost && product.productMode !== "composed")
    ? null
    : product.fullCost;
  const profit = cost === null ? null : price - cost;
  const margin = profit !== null && price > 0 ? profit / price : null;
  return { price, cost, profit, margin };
}

export function applySellingFixedCost(cost: {
  variableCost?: number | null;
  allocatedFixedCost?: number | null;
  fullCost?: number | null;
}, allocatedFixedCost: number) {
  // Older records can have only a full cost and an allocation that included depreciation.
  const variableCost = (cost.variableCost ?? 0) > 0
    ? Number(cost.variableCost)
    : Math.max(0, (cost.fullCost ?? 0) - (cost.allocatedFixedCost ?? 0));
  const allocation = variableCost > 0 ? allocatedFixedCost : 0;
  return { variableCost, allocatedFixedCost: allocation, fullCost: variableCost + allocation };
}

export function calculateIngredientCost(
  quantity: number,
  unitCost: number,
  wasteRate = 0,
) {
  return quantity * unitCost * (1 + wasteRate);
}

export function calculateIngredientCostWithUnits(input: {
  quantity: number;
  quantityUnit: string;
  unitCost: number;
  costUnit: string;
  wasteRate?: number;
}) {
  const costQuantity = convertQuantity(
    input.quantity,
    input.quantityUnit,
    input.costUnit,
  );
  return calculateIngredientCost(
    costQuantity,
    input.unitCost,
    input.wasteRate,
  );
}

export function calculatePurchasePricing(input: {
  packageCount: number;
  referencePackagePrice: number;
  actualPackagePrice?: number;
  totalAmount?: number;
}) {
  const fallbackPackagePrice =
    input.actualPackagePrice ?? input.referencePackagePrice;
  const totalAmount =
    input.totalAmount ?? input.packageCount * fallbackPackagePrice;
  const actualPackagePrice =
    input.packageCount > 0 ? totalAmount / input.packageCount : 0;

  return { actualPackagePrice, totalAmount };
}
