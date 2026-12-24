import { randomUUID } from "node:crypto";
import type { FinanceDirection } from "@/lib/finance";
import {
  defaultSources, expenseSourceId, isPurchaseCost, normalizeSourceName, sourceNameKey,
  type ExpenseClassification, type FinanceSource,
} from "@/lib/finance-sources";
import { connectMongo } from "@/lib/mongodb";
import { Expense } from "@/models/Expense";
import { FinanceSourceModel, RevenueTypeModel, type SourceDocument } from "@/models/FinanceSource";
import { FixedExpense } from "@/models/FixedExpense";
import { DomainError, duplicateKey } from "@/services/v2/errors";

function toSource({ _id, name, direction, scope, comparisonIncomeId }: SourceDocument): FinanceSource {
  return { id: _id, name, direction, scope, comparisonIncomeId };
}

export async function listFinanceSources(direction?: FinanceDirection) {
  await connectMongo();
  const [expenses, incomes] = await Promise.all([
    direction === "income" ? [] : FinanceSourceModel.find({ direction: "expense" }).sort({ name: 1 }).lean(),
    direction === "expense" ? [] : RevenueTypeModel.find().sort({ name: 1 }).lean(),
  ]);
  const catalog = new Map(defaultSources
    .filter((source) => !direction || source.direction === direction)
    .map((source) => [source.id, source]));
  for (const record of [...expenses, ...incomes]) catalog.set(record._id, toSource(record));
  return [...catalog.values()];
}

export async function setExpenseComparison(expenseId: string, incomeId: string | null) {
  const catalog = await listFinanceSources();
  const group = catalog.find((source) => source.id === expenseId && source.direction === "expense");
  if (!group) throw new DomainError("Nhóm chi không hợp lệ.");
  if (incomeId !== null && !catalog.some((source) =>
    source.id === incomeId && source.direction === "income" && source.scope === group.scope
  )) {
    throw new DomainError("Hãy chọn nguồn thu cùng phạm vi với nhóm chi.");
  }

  // Default groups can exist in the catalog before they have a database record.
  const result = await FinanceSourceModel.updateOne(
    { _id: group.id, direction: "expense", scope: group.scope },
    {
      $set: { comparisonIncomeId: incomeId },
      $setOnInsert: { name: group.name, nameKey: sourceNameKey(group.name) },
    },
    { upsert: defaultSources.some((source) => source.id === group.id), runValidators: true },
  );
  if (!result.matchedCount && !result.upsertedCount) throw new DomainError("Không tìm thấy nhóm chi phí.", 404);
  return { expenseId, incomeId };
}

function sourceName(value: string, currentId?: string) {
  const name = normalizeSourceName(value);
  const nameKey = sourceNameKey(name);
  if (!name) throw new DomainError("Vui lòng nhập tên.");
  if (defaultSources.some((source) => source.id !== currentId && sourceNameKey(source.name) === nameKey)) {
    throw new DomainError("Tên này đã được dành cho một nguồn mặc định.", 409);
  }
  return { name, nameKey };
}

export async function createFinanceSource(input: Pick<FinanceSource, "name" | "direction" | "scope">) {
  const { name, nameKey } = sourceName(input.name);
  await connectMongo();
  const model = input.direction === "income" ? RevenueTypeModel : FinanceSourceModel;
  await model.init();
  const conflict = new DomainError("Tên nguồn này đã được sử dụng.", 409);
  if (await model.exists({ direction: input.direction, nameKey })) throw conflict;
  try {
    const record = await model.create({ ...input, name, nameKey, _id: randomUUID() });
    return toSource(record);
  } catch (error) {
    if (duplicateKey(error)) throw conflict;
    throw error;
  }
}

export async function renameExpenseGroup(expenseId: string, name: string) {
  const fields = sourceName(name, expenseId);
  const builtin = defaultSources.find((source) => source.id === expenseId && source.direction === "expense");
  const conflict = new DomainError("Tên nhóm chi phí này đã được sử dụng.", 409);
  await connectMongo();
  await FinanceSourceModel.init();
  if (await FinanceSourceModel.exists({ direction: "expense", nameKey: fields.nameKey, _id: { $ne: expenseId } })) {
    throw conflict;
  }
  try {
    const group = await FinanceSourceModel.findOneAndUpdate(
      { _id: expenseId, direction: "expense", ...(builtin && { scope: builtin.scope }) },
      { $set: fields },
      { upsert: !!builtin, returnDocument: "after", runValidators: true },
    ).lean();
    if (!group) throw new DomainError("Không tìm thấy nhóm chi phí.", 404);
    return toSource(group);
  } catch (error) {
    if (duplicateKey(error)) throw conflict;
    throw error;
  }
}

export async function deleteExpenseGroup(expenseId: string) {
  if (defaultSources.some((source) => source.id === expenseId)) {
    throw new DomainError("Không thể xóa nhóm mặc định.", 409);
  }
  await connectMongo();
  const [expense, schedule] = await Promise.all([
    Expense.exists({ financeSourceId: expenseId }),
    FixedExpense.exists({ financeSourceId: expenseId }),
  ]);
  if (expense) throw new DomainError("Hãy chuyển các khoản chi sang nhóm khác trước khi xóa nhóm này.", 409);
  if (schedule) throw new DomainError("Không thể xóa nhóm đã gắn với lịch chi định kỳ.", 409);
  const result = await FinanceSourceModel.deleteOne({ _id: expenseId, direction: "expense" });
  if (!result.deletedCount) throw new DomainError("Không tìm thấy nhóm chi phí.", 404);
  return { expenseId };
}

export async function resolveFinanceSource(id: string, direction: FinanceDirection) {
  await connectMongo();
  const model = direction === "income" ? RevenueTypeModel : FinanceSourceModel;
  const saved = await model.findById(id).lean();
  const source = saved ? toSource(saved) : defaultSources.find((item) => item.id === id);
  if (!source || source.direction !== direction) throw new DomainError("Nguồn không hợp lệ cho loại giao dịch này.");
  return source;
}

export async function classifyExpense<T extends ExpenseClassification>(fields: T) {
  const source = await resolveFinanceSource(expenseSourceId(fields), "expense");
  if (fields.financeScope && (fields.financeScope === "business") !== (source.scope === "business")) {
    throw new DomainError("Phạm vi của khoản chi không khớp với nhóm đã chọn.");
  }
  if (isPurchaseCost(fields) && source.id !== "milk-purchases") {
    const purchases = await resolveFinanceSource("milk-purchases", "expense");
    throw new DomainError(`Chi phí tiệt trùng và giá vốn phải thuộc nhóm “${purchases.name}”.`);
  }
  return { ...fields, financeSourceId: source.id, financeScope: source.scope };
}
