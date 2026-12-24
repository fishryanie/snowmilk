import { canConvertQuantity, convertQuantity } from "./units";
import { calculateIngredientCostWithUnits } from "./costing";

export type BatchLine = {
  ingredientId: string;
  quantity: number;
  unit: string;
};

export type BatchSource = {
  costUnit?: string;
  averageUnitCost?: number;
  hasCostWarning?: boolean;
};

// Include the starting items, then each dependent batch after all its inputs.
export function batchUpdateOrder(
  changed: unknown[],
  batches: { id?: unknown; _id?: unknown; components?: BatchLine[] }[],
) {
  const dependents = new Map<string, string[]>();
  for (const batch of batches) {
    for (const line of batch.components ?? []) {
      const key = String(line.ingredientId);
      const ids = dependents.get(key) ?? [];
      ids.push(String(batch.id ?? batch._id));
      dependents.set(key, ids);
    }
  }
  const visiting = new Set<string>();
  const done = new Set<string>();
  function visit(id: string) {
    if (done.has(id)) return;
    if (visiting.has(id)) throw new Error("Công thức bán thành phẩm bị lặp vòng.");
    visiting.add(id);
    for (const next of dependents.get(id) ?? []) visit(next);
    visiting.delete(id);
    done.add(id);
  }
  for (const id of changed) visit(String(id));
  return [...done].reverse();
}

export function calculateBatch(
  lines: BatchLine[],
  measuredYield: number | null | undefined,
  sources: ReadonlyMap<string, BatchSource>,
  costUnit: string,
) {
  if (!lines.length) throw new Error("Nhập nguyên liệu cho mẻ.");
  if (measuredYield != null && !(measuredYield > 0)) {
    throw new Error("Sản lượng phải lớn hơn 0.");
  }
  let estimatedYield = 0;
  let batchCost = 0;
  let hasCostWarning = false;
  const used = new Set<string>();
  for (const line of lines) {
    const id = String(line.ingredientId);
    const source = sources.get(id);
    if (!source?.costUnit || !(line.quantity > 0) || !line.unit) {
      throw new Error("Kiểm tra nguyên liệu, lượng dùng và đơn vị của mẻ.");
    }
    if (used.has(id)) throw new Error("Một nguyên liệu đang được chọn nhiều lần.");
    used.add(id);
    // Only add comparable inputs. All lines still contribute to the batch cost.
    if (measuredYield == null && canConvertQuantity(line.unit, costUnit)) {
      estimatedYield += convertQuantity(line.quantity, line.unit, costUnit);
    }
    const unitCost = Number(source.averageUnitCost ?? 0);
    if (unitCost <= 0 || source.hasCostWarning) hasCostWarning = true;
    batchCost += calculateIngredientCostWithUnits({
      quantity: line.quantity,
      quantityUnit: line.unit,
      unitCost,
      costUnit: source.costUnit,
    });
  }
  const yieldQuantity = measuredYield ?? (estimatedYield || null);
  const averageUnitCost = yieldQuantity ? batchCost / yieldQuantity : 0;
  if (!Number.isFinite(batchCost) || !Number.isFinite(averageUnitCost) || !Number.isFinite(yieldQuantity ?? 0)) {
    throw new Error("Giá vốn vượt giới hạn tính toán.");
  }
  return { batchCost, yieldQuantity, yieldEstimated: measuredYield == null, averageUnitCost, hasCostWarning };
}
