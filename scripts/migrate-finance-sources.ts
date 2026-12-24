import { MongoClient, type Db, type Document } from "mongodb";
import { defaultSources, expenseSourceId, sourceNameKey, type FinanceSource, type ExpenseClassification } from "@/lib/finance-sources";
import { getMongoConfig } from "@/lib/mongodb-config";
import type { SourceDocument } from "@/models/FinanceSource";

const sourceDocument = ({ id, name, ...details }: FinanceSource): SourceDocument =>
  ({ _id: id, name, nameKey: sourceNameKey(name), ...details });

function legacyRevenueSource(row: Document): FinanceSource {
  return row.financeScope === "business"
    ? { id: "other-income", name: "Doanh thu khác", direction: "income", scope: "business" }
    : { id: "personal-income", name: "Thu nhập cá nhân", direction: "income", scope: "personal" };
}

export async function migrateFinanceSources(db: Db, apply = false) {
  const sources = db.collection<SourceDocument>("financesources");
  const expenses = db.collection("expenses");
  const schedules = db.collection("fixedexpenses");
  const revenues = db.collection("revenues");
  const [existing, pending, fixed, income] = await Promise.all([
    sources.find({}).toArray(),
    expenses.find({ financeSourceId: null, financeDirection: { $ne: "income" } }).toArray(),
    schedules.find({ financeSourceId: null }).toArray(),
    expenses.find({ financeDirection: "income" }).toArray(),
  ]);
  const defaults = new Map(defaultSources.filter(source => source.direction === "expense").map((source) => [source.id, source]));
  for (const row of income) {
    const source = legacyRevenueSource(row);
    defaults.set(source.id, source);
  }
  const missing = [...defaults.values()].map(sourceDocument).filter((source) => {
    const found = existing.find((item) => item._id === source._id);
    // Expense groups can be renamed without changing their role in the ledger.
    if (found && (found.direction !== source.direction || found.scope !== source.scope ||
      found.nameKey !== (source.direction === "expense" ? sourceNameKey(found.name) : source.nameKey))) {
      throw new Error("Nguồn mặc định bị xung đột: " + source._id);
    }
    return !found;
  });
  const plan = { newSources: missing.length, expenses: pending.length, schedules: fixed.length, receipts: income.length };
  if (!apply) return plan;

  await sources.createIndex({ direction: 1, nameKey: 1 }, { unique: true });
  await revenues.createIndex({ revenueDate: -1, financeSourceId: 1 });
  for (const source of missing) {
    await sources.updateOne({ _id: source._id }, { $setOnInsert: source }, { upsert: true });
  }
  for (const [collection, rows] of [[expenses, pending], [schedules, fixed]] as const) {
    if (!rows.length) continue;
    const result = await collection.bulkWrite(rows.map((row) => ({
      updateOne: {
        filter: { _id: row._id, financeSourceId: null, financeDirection: { $ne: "income" }, updatedAt: row.updatedAt ?? null },
        update: { $set: { financeSourceId: expenseSourceId(row as ExpenseClassification) } },
      },
    })));
    if (result.modifiedCount !== rows.length) throw new Error("Dữ liệu vừa thay đổi. Hãy kiểm tra và chạy lại.");
  }

  // Only older household ledgers may have income in expenses. Preserve the ID,
  // move both sides atomically, and abort if the destination ID already exists.
  if (income.length) {
    await db.client.withSession((session) => session.withTransaction(async () => {
      const rows = await expenses.find({ financeDirection: "income" }, { session }).toArray();
      for (const row of rows) {
        const source = legacyRevenueSource(row);
        if (!defaults.has(source.id) || !(row.expenseDate instanceof Date) || !Number.isSafeInteger(row.amount) || row.amount <= 0) {
          throw new Error("Cần kiểm tra giao dịch cũ " + row._id);
        }
        await revenues.insertOne({
          _id: row._id, financeSourceId: source.id, financeScope: source.scope,
          revenueDate: row.expenseDate, description: row.description, category: row.category,
          amount: row.amount, note: row.note ?? "", createdAt: row.createdAt, updatedAt: row.updatedAt,
        }, { session });
        const removed = await expenses.deleteOne({ _id: row._id, financeDirection: "income" }, { session });
        if (removed.deletedCount !== 1) throw new Error("Giao dịch vừa thay đổi.");
      }
    }));
  }
  return plan;
}

if (import.meta.main) {
  const { uri, dbName } = getMongoConfig();
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
  try {
    const apply = process.argv.includes("--apply");
    const db = client.db(dbName);
    console.log(apply ? "Áp dụng" : "Xem trước", dbName, await migrateFinanceSources(db, apply));
    if (apply) console.log("Còn lại", await migrateFinanceSources(db));
  } finally {
    await client.close();
  }
}
