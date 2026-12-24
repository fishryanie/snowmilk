import { batchUpdateOrder, calculateBatch, type BatchLine, type BatchSource } from "@/lib/calculations/batch";
import { convertQuantity } from "@/lib/calculations/units";
import { BATCH_CATEGORY } from "@/lib/ingredient-code";
import { batchSchema } from "@/lib/validators/resources";
import { Ingredient } from "@/models/Ingredient";
import { Product } from "@/models/Product";
import { DomainError } from "./v2/errors";

async function batchSources(lines: BatchLine[]) {
  const sources = await Ingredient.find({
    _id: { $in: lines.map(line => line.ingredientId) },
    isActive: true,
    category: { $in: ["Nguyên liệu", BATCH_CATEGORY] },
  }).select("costUnit averageUnitCost hasCostWarning").lean();
  return new Map<string, BatchSource>(sources.map(item => [String(item._id), item]));
}

export async function batchPayload(payload: Record<string, unknown>, id?: string) {
  const input = batchSchema.parse(payload);
  const duplicate = await Ingredient.exists({
    ...(id && { _id: { $ne: id } }),
    name: input.name,
  }).collation({ locale: "vi", strength: 2 });
  if (duplicate) throw new DomainError("Tên hàng hóa đã tồn tại.");
  if (id) {
    const batches = await Ingredient.find({ category: BATCH_CATEGORY }).select("components").lean();
    const blocked = new Set(batchUpdateOrder([id.toLowerCase()], batches));
    if (input.components.some(line => blocked.has(line.ingredientId))) {
      throw new DomainError("Bán thành phẩm không thể dùng lại chính nó trực tiếp hoặc qua mẻ khác.");
    }
  }
  const sources = await batchSources(input.components);
  try {
    const costs = calculateBatch(input.components, input.yieldQuantity, sources, input.costUnit);
    return { ...input, ...costs };
  } catch (error) {
    throw new DomainError(error instanceof Error ? error.message : "Công thức không hợp lệ.");
  }
}

export async function refreshBatchCosts(ingredientIds: unknown[]) {
  const all = await Ingredient.find({ category: BATCH_CATEGORY })
    .select("components yieldQuantity yieldEstimated costUnit").lean();
  const byId = new Map(all.map(batch => [String(batch._id), batch]));
  const changed = new Set(ingredientIds.map(String));
  const batches = batchUpdateOrder(ingredientIds, all)
    .filter(id => !changed.has(id)).map(id => byId.get(id)!);
  if (!batches.length) return [];
  const sources = await batchSources(batches.flatMap(batch => batch.components));
  const updates = batches.map(batch => {
    const costs = calculateBatch(
      batch.components, batch.yieldEstimated ? null : batch.yieldQuantity, sources, batch.costUnit,
    );
    sources.set(String(batch._id), { ...costs, costUnit: batch.costUnit });
    return {
      updateOne: {
        filter: { _id: batch._id },
        update: { $set: costs },
      },
    };
  });
  await Ingredient.bulkWrite(updates);
  return batches.map(batch => batch._id);
}

export async function checkBatchReferences(
  id: string,
  existing: { category?: string; costUnit?: string },
  next?: Record<string, unknown>,
) {
  const isBatch = existing.category === BATCH_CATEGORY;
  if (next && isBatch !== (next.category === BATCH_CATEGORY)) {
    throw new DomainError("Không thể chuyển đổi giữa hàng mua và bán thành phẩm.");
  }
  if (!isBatch && existing.category !== "Nguyên liệu") return;
  if (next && next.category === existing.category && next.isActive !== false) {
    try {
      if (existing.costUnit && next.costUnit) {
        convertQuantity(1, existing.costUnit, String(next.costUnit));
        return;
      }
    } catch {
      // Incompatible units are safe only if no formula depends on this item.
    }
  }
  const reference = await Ingredient.findOne({ "components.ingredientId": id }).select("name").lean()
    ?? (isBatch && await Product.findOne({ "ingredientItems.ingredientId": id }).select("name").lean());
  if (reference) {
    throw new DomainError(`Hãy sửa công thức “${reference.name}” trước khi thay đổi hoặc xóa thành phần này.`, 409);
  }
}
