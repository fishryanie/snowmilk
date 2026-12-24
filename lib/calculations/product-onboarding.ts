import {
  calculateIngredientCostWithUnits,
  calculateProductCost,
} from "./costing";

export type RecipeCostLine = {
  quantity: number;
  unit: string;
  unitCost: number;
  costUnit: string;
};

export function calculateRecipeCost(
  yieldMl: number,
  ingredients: RecipeCostLine[],
) {
  const ingredientCost = ingredients.reduce(
    (total, ingredient) =>
      total +
      calculateIngredientCostWithUnits({
        quantity: ingredient.quantity,
        quantityUnit: ingredient.unit,
        unitCost: ingredient.unitCost,
        costUnit: ingredient.costUnit,
      }),
    0,
  );
  return {
    ingredientCost,
    costPerMl: yieldMl > 0 ? ingredientCost / yieldMl : 0,
  };
}

export function calculateInlinePackagingUnitCost(input: {
  packageQuantity: number;
  packagePrice: number;
}) {
  return input.packageQuantity > 0
    ? input.packagePrice / input.packageQuantity
    : 0;
}

export function calculateOnboardingProductCost(input: {
  milkCost: number;
  toppingCost: number;
  packagingCost: number;
  overheadRate: number;
  allocatedFixedCost: number;
}) {
  return { recipeCost: input.milkCost, ...calculateProductCost(input) };
}
