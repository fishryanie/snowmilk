import { buildSellerEstimator, type SellerProduct } from "@/lib/calculations/best-sellers";
import { catalogStoreId, productScope } from "@/lib/product-catalog";
import { Product } from "@/models/Product";

// Keep only the menu and estimates in process memory, never receipts or financial reports.
// Concurrent dashboard requests share the same projected catalog read.
export function createSellerLoader(read: () => Promise<SellerProduct[]>) {
  let cached: { scope: string; expires: number; promise: Promise<ReturnType<typeof buildSellerEstimator>> } | undefined;
  return (scope: string, now = Date.now()) => {
    if (cached && cached.scope === scope && cached.expires > now) return cached.promise;
    const promise = read().then(buildSellerEstimator).catch(error => {
      if (cached?.promise === promise) cached = undefined;
      throw error;
    });
    cached = { scope, expires: now + 60_000, promise };
    return promise;
  };
}

const load = createSellerLoader(() => Product.find({ ...productScope(), isActive: { $ne: false } })
  .select("name groupName unit toppingName toppingIngredientId toppingGrams " +
    "ingredientItems.ingredientId ingredientItems.ingredientCode ingredientItems.itemName ingredientItems.quantity ingredientItems.unit " +
    "packagingItems.ingredientId packagingItems.ingredientCode packagingItems.ingredientName packagingItems.quantity packagingItems.costUnit -_id")
  .lean<SellerProduct[]>().exec());

export function loadSellerEstimator() {
  return load(`${Product.db.name}:${catalogStoreId()}`);
}
