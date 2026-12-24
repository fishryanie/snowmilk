import { dailyClosingsFromWorkbook } from "@/lib/sales-import";
import { connectMongo } from "@/lib/mongodb";
import type { ParsedWorkbook } from "@/lib/excel/mapper";
import { importSummary } from "@/lib/excel/mapper";
import { facilityExpense } from "@/lib/facility-expense";
import { Expense } from "@/models/Expense";
import { ImportLog } from "@/models/ImportLog";
import { Ingredient } from "@/models/Ingredient";
import { Product } from "@/models/Product";
import { Purchase } from "@/models/Purchase";
import { Revenue } from "@/models/Revenue";
import { ProductSize } from "@/models/Size";
import {
  recalculateIngredientAverages,
  recalculateProductCosts,
} from "@/services/resource.service";

const upserts = (
  records: Record<string, unknown>[],
  key: "code" | "legacyId",
) =>
  records.map((record) => ({
    updateOne: {
      filter: { [key]: record[key] },
      update: { $set: record },
      upsert: true,
    },
  }));

export async function persistWorkbook(
  parsed: ParsedWorkbook,
  fileName: string,
) {
  const sales = dailyClosingsFromWorkbook(parsed.sales);
  const assets = parsed.equipment.map(facilityExpense);
  await connectMongo();

  await Promise.all([
    assets.length
      ? Expense.bulkWrite(assets.map(asset => ({ updateOne: {
          filter: { "asset.code": asset.asset.code },
          update: { $setOnInsert: asset },
          upsert: true,
        } })), { ordered: false })
      : null,
    parsed.sizes.length
      ? ProductSize.bulkWrite(upserts(parsed.sizes, "code"), { ordered: false })
      : null,
    parsed.ingredients.length
      ? Ingredient.bulkWrite(upserts(parsed.ingredients, "code"), { ordered: false })
      : null,
    parsed.products.length
      ? Product.bulkWrite(upserts(parsed.products, "code"), { ordered: false })
      : null,
    parsed.purchases.length
      ? Purchase.bulkWrite(upserts(parsed.purchases, "legacyId"), { ordered: false })
      : null,
    sales.length
      ? Revenue.bulkWrite(sales.map(record => ({ updateOne: {
          filter: { saleDate: record.saleDate, financeSourceId: "milk-shop" },
          // Re-importing a workbook must not overwrite a manually closed day.
          update: { $setOnInsert: { ...record, financeScope: "business" } }, upsert: true,
        } })), { ordered: false })
      : null,
  ]);

  const [ingredients, sizes] = await Promise.all([
    Ingredient.find().select("_id code name").lean(),
    ProductSize.find().select("_id name").lean(),
  ]);
  const ingredientsByCode = new Map(
    ingredients.map((ingredient) => [ingredient.code, ingredient]),
  );
  const ingredientsByName = new Map(
    ingredients.map((ingredient) => [ingredient.name, ingredient]),
  );
  const sizesByName = new Map(sizes.map((size) => [size.name, size]));
  await Promise.all([
    parsed.purchases.length
      ? Purchase.bulkWrite(
          parsed.purchases.flatMap((purchase) => {
            const ingredient = ingredientsByCode.get(
              String(purchase.itemCode ?? ""),
            );
            return ingredient
              ? [{
                  updateOne: {
                    filter: { legacyId: purchase.legacyId },
                    update: { $set: { ingredientId: ingredient._id } },
                  },
                }]
              : [];
          }),
          { ordered: false },
        )
      : null,
    parsed.products.length
      ? Product.bulkWrite(
          parsed.products.flatMap((product) => {
            const ingredient = ingredientsByName.get(
              String(product.toppingName ?? ""),
            );
            const size = sizesByName.get(String(product.sizeName ?? ""));
            return ingredient && size
              ? [{
                  updateOne: {
                    filter: { code: product.code },
                    update: {
                      $set: {
                        toppingIngredientId: ingredient._id,
                        sizeId: size._id,
                        hasCostWarning:
                          Number(product.fullCost ?? 0) >
                          Number(product.sellingPrice ?? 0) * 2,
                      },
                    },
                  },
                }]
              : [];
          }),
          { ordered: false },
        )
      : null,
  ]);
  await recalculateIngredientAverages(
    {},
    {
      normalizePurchaseUnits: true,
      recalculateProducts: false,
    },
  );
  await recalculateProductCosts();

  const summary = importSummary(parsed);
  await ImportLog.create({
    fileName,
    fileHash: parsed.fileHash,
    dryRun: false,
    sheets: summary.sheets.map(({ errors, ...sheet }) => ({
      ...sheet,
      rowErrors: errors,
    })),
    totals: summary.totals,
  });
  return summary;
}
