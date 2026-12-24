import { expect, test } from "bun:test";
import { buildSellerEstimator, type SellerProduct } from "./best-sellers";

function pack(ingredientCode: string, ingredientName: string, quantity = 1) {
  return { ingredientCode, ingredientName, quantity, costUnit: "cái" };
}
function milk(flavor: string, code: string, size: string): SellerProduct {
  return {
    name: `Sữa tuyết ${flavor} - ${size}`, groupName: "Sữa Tuyết", unit: "ly",
    packagingItems: [pack("spoon", "Muỗng"), pack(size, "Ly size " + size), pack("lid", "Nắp")],
    toppingName: code,
    ingredientItems: [
      { ingredientCode: "base", itemName: "Sữa nền", unit: "ml", quantity: 350 },
      { ingredientCode: code, itemName: code, unit: "g", quantity: 20 },
    ],
  };
}
function receipt(itemCode: string, quantity: number, costUnit = "cái") {
  return { itemCode, quantity, costUnit };
}
const menu = [
  milk("Oreo", "oreo", "M"), milk("Oreo", "oreo", "L"),
  milk("Milo", "choco", "M"), milk("Milo", "choco", "L"),
  { name: "Sữa tươi", unit: "chai 430 ml", packagingItems: [pack("bottle", "Chai sữa")] },
];

test("counts each size once, ranks menu names, and caps flavor portions to cups", () => {
  const estimate = buildSellerEstimator(menu);
  const report = estimate([
    receipt("M", 60), receipt("L", 40), receipt("lid", 500), receipt("spoon", 750),
    receipt("oreo", 2, "kg"), receipt("choco", 1000, "g"), receipt("bottle", 80),
    receipt("base", 1000, "l"), receipt("choco", 1000, "ml"),
  ]);
  expect(report.bestSellers).toEqual([
    { name: "Sữa tuyết", unit: "ly", quantity: 100, rank: 1 },
    { name: "Sữa tươi", unit: "chai", quantity: 80, rank: 2 },
  ]);
  expect(report.snowFlavors).toEqual([
    { name: "Oreo", unit: "ly", quantity: 67, rank: 1 },
    { name: "Milo", unit: "ly", quantity: 33, rank: 2 },
  ]);
});

test("toppings without cups give a lower estimate, common inputs never identify a flavor", () => {
  const estimate = buildSellerEstimator(menu);
  const report = estimate([receipt("oreo", 1, "kg"), receipt("choco", 1000, "g")]);
  expect(report.bestSellers[0].quantity).toBe(100);
  expect(report.snowFlavors.map(row => row.rank)).toEqual([1, 1]);
  expect(estimate([receipt("M", 50)]).snowFlavors).toEqual([]);
  expect(estimate([receipt("lid", 500), receipt("base", 40, "l")])).toEqual({ bestSellers: [], snowFlavors: [] });
  const shared = buildSellerEstimator([milk("Oreo", "oreo", "M"), milk("Mix", "oreo", "L")]);
  expect(shared([receipt("oreo", 1, "kg")]).snowFlavors).toEqual([]);
});

test("shared containers are pooled once, with no arbitrary split across dishes", () => {
  const tub = pack("BB029", "Thùng xô tròn", 2);
  const estimate = buildSellerEstimator(["Flan xô - Matcha", "Flan xô - Socola", "Flan mix - Matcha"]
    .map(name => ({ name, unit: "xô", packagingItems: [tub] })));
  expect(estimate([receipt("BB029", 101)]).bestSellers).toEqual([
    { name: "Flan mix / Flan xô", quantity: 50, unit: "xô", rank: 1 },
  ]);
});

test("uses dedicated ingredients when no container exists, ignores invalid doses and ambiguous names", () => {
  const estimate = buildSellerEstimator([
    { name: "Bánh", ingredientItems: [
      { ingredientId: "a", itemName: "Bột", quantity: 50, unit: "g" },
      { ingredientId: "b", itemName: "Kem", quantity: 10, unit: "g" },
    ] },
    { name: "Món khác", ingredientItems: [{ ingredientId: "c", itemName: "Bột", quantity: 20, unit: "g" }] },
    { name: "Lỗi", packagingItems: [pack("bad", "Ly", 0)] },
  ]);
  const report = estimate([
    { ingredientId: "a", quantity: 1, costUnit: "kg" },
    { ingredientId: "b", quantity: 110, costUnit: "g" },
    { itemCode: "MUA-LE", itemName: "Bột", quantity: 50, costUnit: "kg" },
    receipt("bad", 500),
  ]);
  expect(report.bestSellers).toEqual([{ name: "Bánh", unit: "phần", quantity: 11, rank: 1 }]);
});

test("unchanged totals reuse the snapshot while edits and deletions are immediate", () => {
  const estimate = buildSellerEstimator(menu);
  const initial = estimate([receipt("M", 60)]);
  expect(estimate([receipt("M", 20), receipt("M", 40)])).toBe(initial);
  expect(estimate([receipt("M", 10)]).bestSellers[0].quantity).toBe(10);
  expect(estimate([]).bestSellers).toEqual([]);
});
