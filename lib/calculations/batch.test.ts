import { describe, expect, test } from "bun:test";
import { calculateBatch } from "./batch";
import { batchSchema, resourceSchemas } from "../validators/resources";

const milk = "507f1f77bcf86cd799439013";
const sugar = "507f1f77bcf86cd799439014";
const sources = new Map([
  [milk, { averageUnitCost: 24000, costUnit: "lít" }],
  [sugar, { averageUnitCost: 20000, costUnit: "kg" }],
]);
const components = [
  { ingredientId: milk, quantity: 3000, unit: "ml" },
  { ingredientId: sugar, quantity: 225, unit: "g" },
];
const formula = {
  name: "Sữa nền",
  category: "Bán thành phẩm",
  yieldQuantity: 2800,
  costUnit: "ml",
  components,
};

describe("batch costing", () => {
  test("uses the measured yield and retains fractional unit prices", () => {
    const costs = calculateBatch(components, 2800, sources, "ml");
    expect(costs.batchCost).toBe(76500);
    expect(costs.averageUnitCost * 350).toBeCloseTo(9562.5);
    expect(costs.hasCostWarning).toBe(false);
  });

  test("rejects duplicate, missing and incompatible raw ingredients", () => {
    expect(() => calculateBatch([...components, components[0]], 100, sources, "ml")).toThrow();
    expect(() => calculateBatch(components, 100, new Map(), "ml")).toThrow();
    expect(() => calculateBatch([{ ...components[0], unit: "g" }], 100, sources, "ml")).toThrow();
  });

  test("estimates compatible quantities only while costing every ingredient", () => {
    for (const yieldQuantity of [undefined, null, "", " "]) {
      expect(batchSchema.safeParse({ ...formula, yieldQuantity }).success).toBe(true);
    }
    const cream = "507f1f77bcf86cd799439015";
    const costs = calculateBatch([
      ...components, { ingredientId: cream, quantity: 0.1, unit: "lít" },
    ], undefined, new Map(sources).set(cream, { costUnit: "ml", averageUnitCost: 100 }), "ml");
    expect(costs.yieldQuantity).toBe(3100);
    expect(costs.yieldEstimated).toBe(true);
    expect(costs.averageUnitCost).toBeCloseTo(86500 / 3100);
    expect(calculateBatch(components, null, sources, "kg").yieldQuantity).toBeCloseTo(0.225);
    expect(calculateBatch(components, 2800, sources, "ml").yieldEstimated).toBe(false);
  });

  test("keeps the cost of a batch with no compatible yield unit", () => {
    const costs = calculateBatch([components[1]], null, sources, "ml");
    expect(costs.yieldQuantity).toBeNull();
    expect(costs.batchCost).toBe(4500);
    expect(costs.averageUnitCost).toBe(0);
  });

  test("requires positive measured yield, valid lines and server-derived cost", () => {
    expect(resourceSchemas.ingredients.safeParse(formula).success).toBe(true);
    for (const patch of [
      { yieldQuantity: 0 }, { components: [] }, { costUnit: "hộp" },
      { components: [{ ...components[0], quantity: -1 }] }, { averageUnitCost: 1 },
    ]) {
      expect(batchSchema.safeParse({ ...formula, ...patch }).success).toBe(false);
    }
    expect(resourceSchemas.purchases.safeParse({
      source: "new", itemName: "Sữa nền", category: formula.category, purchaseDate: new Date(),
      purchaseUnit: "mẻ", packageCount: 1, packageQuantity: 2800, costUnit: "ml", totalAmount: 500,
    }).success).toBe(false);
  });
});
