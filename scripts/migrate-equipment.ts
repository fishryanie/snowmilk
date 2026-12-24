import { mkdir, readFile, writeFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { BSON, MongoClient, type Db } from "mongodb";
import { facilityExpense } from "@/lib/facility-expense";
import { getMongoConfig } from "@/lib/mongodb-config";

export async function migrateEquipment(db: Db, apply = false, backupDir = "backups") {
  const from = db.collection("equipment");
  const to = db.collection("expenses");
  const records = await from.find().sort({ _id: 1 }).toArray();
  const converted = records.map(row => ({ _id: row._id, ...facilityExpense(row) }));
  const ids = converted.map(row => row._id);
  const codes = converted.map(row => row.asset.code);
  const amount = converted.reduce((sum, row) => sum + row.amount, 0);
  const summary = { pending: records.length, amount };
  if (!records.length) return summary;
  if (new Set(codes).size !== records.length ||
      await to.findOne({ $or: [{ _id: { $in: ids } }, { "asset.code": { $in: codes } }] })) {
    throw new Error("Trùng ID hoặc mã tài sản. Chưa chuyển dữ liệu.");
  }
  if (!apply) return summary;

  const backup = `${backupDir}/equipment-${new Date().toISOString().replace(/[:.]/g, "-")}.bson`;
  await mkdir(backupDir, { recursive: true });
  const original = BSON.serialize({ records });
  await writeFile(backup, original, { flag: "wx", mode: 0o600 });
  if (!(await readFile(backup)).equals(original)) throw new Error("Bản sao lưu không khớp.");
  await to.createIndex({ "asset.code": 1 }, { sparse: true, unique: true });

  await db.client.withSession(session => session.withTransaction(async () => {
    const current = await from.find({}, { session }).sort({ _id: 1 }).toArray();
    if (!isDeepStrictEqual(current, records)) throw new Error("Tài sản vừa thay đổi. Hãy kiểm tra lại.");
    await to.insertMany(converted, { session, ignoreUndefined: true });
    const saved = await to.find({ _id: { $in: ids } }, { session }).sort({ _id: 1 }).toArray();
    const expected = BSON.deserialize(BSON.serialize({ converted }, { ignoreUndefined: true })).converted;
    if (!isDeepStrictEqual(saved, expected)) throw new Error("Dữ liệu sau khi chuyển không khớp.");
    const removed = await from.deleteMany({ _id: { $in: ids } }, { session });
    if (removed.deletedCount !== ids.length) throw new Error("Số lượng tài sản không khớp.");
  }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } }));
  return { ...summary, pending: 0, moved: records.length, backup };
}

if (import.meta.main) {
  const { uri, dbName } = getMongoConfig();
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
  try {
    console.log(await migrateEquipment(client.db(dbName), process.argv.includes("--apply")));
  } finally {
    await client.close();
  }
}
