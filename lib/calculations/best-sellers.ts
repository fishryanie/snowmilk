import { canConvertQuantity, convertQuantity } from "./units";

type RecipeLine = {
  ingredientId?: unknown;
  ingredientCode?: string;
  ingredientName?: string;
  itemName?: string;
  quantity: number;
  unit?: string;
  costUnit?: string;
};

export type SellerProduct = {
  name: string;
  groupName?: string;
  unit?: string;
  toppingName?: string;
  toppingIngredientId?: unknown;
  toppingGrams?: number;
  packagingItems?: RecipeLine[];
  ingredientItems?: RecipeLine[];
};

export type SellerPurchase = {
  ingredientId?: unknown;
  itemCode?: string;
  itemName?: string;
  costUnit?: string;
  quantity?: number;
};

type Estimate = { name: string; unit: string; quantity: number };
const snow = "Sữa tuyết";
const normalize = (s?: string | null) => (s ?? "").normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
const container = /^(?:ly|cốc|chai|hũ|hộp|tô|chén|bát|khay|(?:thùng )?xô|lọ|lon)(?:\s|$)/i;

function rank(rows: Estimate[]) {
  let rank = 0;
  return rows.filter(row => row.quantity > 0)
    .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name, "vi"))
    .map((row, i, sorted) => {
      if (row.quantity !== sorted[i - 1]?.quantity) rank = i + 1;
      return { ...row, rank };
    });
}

// Use whole portions. If topping purchases exceed cups, preserve their proportions
// and distribute rounding leftovers without inventing additional cups.
function capFlavors(rows: Estimate[], cups: number) {
  const total = rows.reduce((sum, row) => sum + row.quantity, 0);
  if (!cups || total <= cups) return rows;
  const scaled = rows.map(row => {
    const exact = row.quantity * cups / total;
    return { ...row, quantity: Math.floor(exact), fraction: exact % 1 };
  }).sort((a, b) => b.fraction - a.fraction || a.name.localeCompare(b.name, "vi"));
  const remainder = cups - scaled.reduce((sum, row) => sum + row.quantity, 0);
  return scaled.map(({ name, unit, quantity }, i) => ({ name, unit, quantity: quantity + Number(i < remainder) }));
}

type Material = {
  unit: string;
  dose: number;
  dishes: Set<string>;
  flavors: Set<string>;
  packaging: boolean;
  topping: boolean;
};

// Compile the current menu once. A receipt supplies one material, irrespective
// of how many sizes or recipes reference it.
export function buildSellerEstimator(products: SellerProduct[]) {
  const aliases = new Map<string, Material | null>();
  const materials = new Set<Material>();
  const units = new Map<string, string>();
  const packaged = new Set<string>();

  function register(line: RecipeLine, dish: string, flavor: string, packaging: boolean, topping: boolean) {
    const unit = line.unit || line.costUnit;
    if (!unit || !(line.quantity > 0)) return;
    const keys = [
      line.ingredientId && `id:${line.ingredientId}`,
      line.ingredientCode && `code:${normalize(line.ingredientCode)}`,
      (line.ingredientName || line.itemName) && `name:${normalize(line.ingredientName || line.itemName)}`,
    ].filter((key): key is string => !!key);
    if (!keys.length) return;
    const material: Material = aliases.get(keys[0]) ?? {
      unit, dose: line.quantity, dishes: new Set(), flavors: new Set(), packaging, topping,
    };
    for (const key of keys) {
      // Ambiguous names must never claim a loose purchase.
      aliases.set(key, aliases.has(key) && aliases.get(key) !== material ? null : material);
    }
    materials.add(material);
    material.dishes.add(dish);
    if (flavor) material.flavors.add(flavor);
    material.topping ||= topping;
    // Without a size breakdown use the larger dose to avoid overestimating.
    material.dose = canConvertQuantity(unit, material.unit)
      ? Math.max(material.dose, convertQuantity(line.quantity, unit, material.unit))
      : Infinity;
  }

  for (const product of products) {
    const name = product.name.normalize("NFC").trim().replace(/\s+(?:[-–]\s*)?(?:size\s*)?(?:XS|S|M|L|XL|XXL)$/i, "");
    const isSnow = normalize(product.groupName) === snow || /^sữa tuyết(?:\s|$)/i.test(name);
    const dish = isSnow ? snow : name.split(/\s+[-–]\s+/)[0];
    const flavor = isSnow ? name.replace(/^sữa tuyết\s*[-–]?\s*/i, "").trim() || product.toppingName || "" : "";
    units.set(dish, isSnow ? "ly" : product.unit?.split(/\s+\d/)[0] || "phần");

    // Select one serving container per recipe. Lids, straws, bags and spoons
    // do not represent additional portions.
    const pack = product.packagingItems?.find(line => line.quantity > 0 &&
      container.test(line.ingredientName?.trim() ?? ""));
    if (pack) {
      packaged.add(dish);
      register(pack, dish, flavor, true, false);
    }
    const ingredients = product.ingredientItems ?? [];
    const toppings = product.toppingName?.split(",").map(normalize) ?? [];
    for (const line of ingredients) {
      const item = normalize(line.itemName);
      const topping = (item && (toppings.includes(item) || item === normalize(flavor))) ||
        /^TP-?\d/i.test(line.ingredientCode ?? "");
      register(line, dish, flavor, false, topping);
    }
    if (!ingredients.length && product.toppingIngredientId && product.toppingGrams) {
      register({ ingredientId: product.toppingIngredientId, itemName: product.toppingName,
        quantity: product.toppingGrams, unit: "g" }, dish, flavor, false, true);
    }
  }

  // Exclude shared bases and ambiguous toppings before processing any receipts.
  // A cup shared with a different drink cannot establish the snow milk total.
  for (const material of materials) {
    const { dishes, flavors, packaging, topping } = material;
    const [dish] = dishes;
    const usable = packaging
      ? dishes.size === 1 || (!dishes.has(snow) && new Set([...dishes].map(name => units.get(name))).size === 1)
      : dishes.size === 1 && (dish === snow ? topping && flavors.size === 1 : !packaged.has(dish));
    if (!usable) materials.delete(material);
  }

  function estimate(totals: Map<Material, number>) {
    const dishes = new Map<string, Estimate>();
    const flavors = new Map<string, Estimate>();
    for (const [material, amount] of totals) {
      const { dishes: owners, packaging, dose } = material;
      const quantity = Math.floor(amount / dose + 1e-9);
      if (!quantity) continue;
      const [dish] = owners;
      const unit = units.get(dish)!;
      if (packaging) {
        // Shared containers support a combined estimate only (e.g. flan xô and flan mix).
        const name = [...owners].sort().join(" / ");
        dishes.set(name, { name, unit, quantity: (dishes.get(name)?.quantity ?? 0) + quantity });
      } else {
        const target = dish === snow ? flavors : dishes;
        const name = dish === snow ? [...material.flavors][0] : dish;
        target.set(name, { name, unit, quantity: Math.min(target.get(name)?.quantity ?? Infinity, quantity) });
      }
    }
    const cups = dishes.get(snow)?.quantity ?? 0;
    const snowFlavors = rank(capFlavors([...flavors.values()], cups));
    if (!cups && snowFlavors.length) {
      dishes.set(snow, { name: snow, unit: "ly", quantity: snowFlavors.reduce((sum, row) => sum + row.quantity, 0) });
    }
    return { bestSellers: rank([...dishes.values()]), snowFlavors };
  }

  const snapshots = new Map<string, ReturnType<typeof estimate>>();
  return (purchases: SellerPurchase[]) => {
    const totals = new Map<Material, number>();
    for (const row of purchases) {
      if (!row.quantity || row.quantity <= 0 || !Number.isFinite(row.quantity) || !row.costUnit) continue;
      const code = normalize(row.itemCode);
      const material = (row.ingredientId ? aliases.get(`id:${row.ingredientId}`) : undefined)
        ?? (code && code !== "mua-le" ? aliases.get(`code:${code}`) : aliases.get(`name:${normalize(row.itemName)}`));
      if (!material || !materials.has(material) || !canConvertQuantity(row.costUnit, material.unit)) continue;
      const quantity = convertQuantity(row.quantity, row.costUnit, material.unit);
      totals.set(material, (totals.get(material) ?? 0) + quantity);
    }
    // Identical inputs can share a snapshot even across overlapping date filters.
    const key = Array.from(materials, item => totals.get(item) ?? 0).join(",");
    const cached = snapshots.get(key);
    if (cached) return cached;
    const result = estimate(totals);
    if (snapshots.size >= 32) snapshots.delete(snapshots.keys().next().value!);
    snapshots.set(key, result);
    return result;
  };
}

export type SellerReport = ReturnType<ReturnType<typeof buildSellerEstimator>>;
