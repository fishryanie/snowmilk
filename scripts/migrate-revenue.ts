import { MongoClient, type Db, type ObjectId } from "mongodb";
import { getMongoConfig } from "@/lib/mongodb-config";
import { dailySaleSchema } from "@/lib/validators/sales";
import { vietnamDateKey, vietnamDayBoundary } from "@/lib/vietnam-date";
import type { RevenueDocument } from "@/models/Revenue";

type Entry = RevenueDocument & { _id: ObjectId };
type SalaryMethod = "cash" | "transfer";

// Copy once by original ID. Reruns must never overwrite edits in the unified list.
export async function migrateRevenue(db: Db, salaryMethod: SalaryMethod, apply = false) {
  const target = db.collection<Entry>("revenueentries");
  const [sales, receipts] = await Promise.all([
    db.collection("sales").find({}).toArray(),
    db.collection("revenues").find({}).toArray(),
  ]);
  const entries: Entry[] = sales.map(({ _id, saleDate, cashReceived, bankTransferReceived }) => ({
    _id, saleDate, cashReceived, bankTransferReceived, financeScope: "business", financeSourceId: "milk-shop",
  }));
  for (const receipt of receipts) {
    const text = [receipt.description, receipt.category, receipt.note].join(" ");
    if (receipt.financeScope !== "personal" || !/eboost/i.test(text)) {
      throw new Error("Cần xác định loại và phương thức thu cho khoản " + receipt._id);
    }
    entries.push({
      _id: receipt._id, saleDate: receipt.revenueDate, financeScope: "personal", financeSourceId: "eboost-salary",
      cashReceived: salaryMethod === "cash" ? receipt.amount : 0,
      bankTransferReceived: salaryMethod === "transfer" ? receipt.amount : 0,
    });
  }
  const ids = entries.map(entry => entry._id);
  if (new Set(ids.map(String)).size !== entries.length) throw new Error("Trùng mã giữa hai sổ cũ.");
  for (const entry of entries) {
    const { saleDate, financeSourceId, cashReceived, bankTransferReceived } = entry;
    const date = vietnamDateKey(saleDate);
    dailySaleSchema.parse({ saleDate: date, financeSourceId, cashReceived, bankTransferReceived });
    entry.saleDate = vietnamDayBoundary(date);
  }
  const existing = await target.find({ _id: { $in: ids } }).toArray();
  const known = new Set(existing.map(entry => String(entry._id)));
  const pending = entries.filter(entry => !known.has(String(entry._id)));
  const summary = { milk: sales.length, salary: receipts.length, salaryMethod, pending: pending.length };
  if (!apply) return summary;

  await target.createIndex({ saleDate: -1, _id: -1 });
  if (pending.length) {
    await target.bulkWrite(pending.map(entry => ({
      updateOne: { filter: { _id: entry._id }, update: { $setOnInsert: entry }, upsert: true },
    })));
    const saved = await target.find({ _id: { $in: pending.map(entry => entry._id) } }).toArray();
    const byId = new Map(saved.map(entry => [String(entry._id), entry]));
    for (const entry of pending) {
      const actual = byId.get(String(entry._id));
      if (!actual || actual.saleDate.getTime() !== entry.saleDate.getTime() ||
          actual.financeSourceId !== entry.financeSourceId || actual.financeScope !== entry.financeScope ||
          actual.cashReceived !== entry.cashReceived || actual.bankTransferReceived !== entry.bankTransferReceived) {
        throw new Error("Khoản thu không khớp " + entry._id);
      }
    }
  }
  return { ...summary, verified: pending.length };
}

if (import.meta.main) {
  const method = process.argv.find(arg => arg.startsWith("--salary="))?.slice("--salary=".length);
  if (method !== "cash" && method !== "transfer") throw new Error("Chọn --salary=cash hoặc --salary=transfer.");
  const { uri, dbName } = getMongoConfig();
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
  try {
    const apply = process.argv.includes("--apply");
    console.log(apply ? "Áp dụng" : "Xem trước", await migrateRevenue(client.db(dbName), method, apply));
  } finally {
    await client.close();
  }
}
