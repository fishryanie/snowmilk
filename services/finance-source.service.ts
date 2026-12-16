import { randomUUID } from "node:crypto";
import type { FinanceDirection } from "@/lib/finance";
import {
  defaultSources, expenseSourceId, isPurchaseCost, normalizeSourceName, sourceNameKey,
  type ExpenseClassification, type FinanceSource,
} from "@/lib/finance-sources";
import { connectMongo } from "@/lib/mongodb";
import { FinanceSourceModel, type SourceDocument } from "@/models/FinanceSource";
import { DomainError, duplicateKey } from "@/services/v2/errors";

function toSource({ _id, name, direction, scope, comparisonIncomeId }: SourceDocument): FinanceSource {
  return { id: _id, name, direction, scope, comparisonIncomeId };
}

export async function listFinanceSources(includePersonal: boolean) {
  await connectMongo();
  const saved = await FinanceSourceModel.find(includePersonal ? {} : { scope: "business" })
    .sort({ name: 1 }).lean();
  // A fresh database can accept shop closings before the first migration.
  const catalog = new Map(defaultSources.filter((source) => includePersonal || source.scope === "business")
    .map((source) => [source.id, source]));
  for (const record of saved) catalog.set(record._id, toSource(record));
  return [...catalog.values()];
}

export async function setExpenseComparison(expenseId: string, incomeId: string | null) {
  const catalog = await listFinanceSources(true);
  const group = catalog.find((source) => source.id === expenseId && source.direction === "expense");
  if (!group) throw new DomainError("Nhóm chi không hợp lệ.");
  if (incomeId !== null && !catalog.some((source) =>
    source.id === incomeId && source.direction === "income" && source.scope === group.scope
  )) {
    throw new DomainError("Hãy chọn nguồn thu cùng phạm vi với nhóm chi.");
  }

  // Default groups can exist in the catalog before they have a database record.
  await FinanceSourceModel.updateOne(
    { _id: group.id, direction: "expense", scope: group.scope },
    {
      $set: { comparisonIncomeId: incomeId },
      $setOnInsert: { name: group.name, nameKey: sourceNameKey(group.name) },
    },
    { upsert: true, runValidators: true },
  );
  return { expenseId, incomeId };
}

export async function createFinanceSource(input: Pick<FinanceSource, "name" | "direction" | "scope">) {
  const name = normalizeSourceName(input.name);
  const nameKey = sourceNameKey(name);
  const conflict = new DomainError("Tên nguồn này đã được sử dụng.", 409);
  if (defaultSources.some((source) => sourceNameKey(source.name) === nameKey)) throw conflict;
  await connectMongo();
  await FinanceSourceModel.init();
  try {
    const record = await FinanceSourceModel.create({ ...input, name, nameKey, _id: randomUUID() });
    return toSource(record);
  } catch (error) {
    if (duplicateKey(error)) throw conflict;
    throw error;
  }
}

export async function resolveFinanceSource(id: string, direction: FinanceDirection) {
  let source = defaultSources.find((item) => item.id === id);
  if (!source) {
    await connectMongo();
    const custom = await FinanceSourceModel.findById(id).lean();
    if (custom) source = toSource(custom);
  }
  if (!source || source.direction !== direction) throw new DomainError("Nguồn không hợp lệ cho loại giao dịch này.");
  if (source.id === "milk-shop") throw new DomainError("Hãy ghi doanh thu tiệm sữa ở màn hình chốt ngày.");
  return source;
}

export async function classifyExpense<T extends ExpenseClassification>(fields: T) {
  const source = await resolveFinanceSource(expenseSourceId(fields), "expense");
  if (fields.financeScope && (fields.financeScope === "business") !== (source.scope === "business")) {
    throw new DomainError("Phạm vi của khoản chi không khớp với nhóm đã chọn.");
  }
  if (isPurchaseCost(fields) && source.id !== "milk-purchases") {
    throw new DomainError("Chi phí tiệt trùng và giá vốn phải thuộc nhóm nhập hàng bán sữa.");
  }
  return { ...fields, financeSourceId: source.id, financeScope: source.scope };
}
