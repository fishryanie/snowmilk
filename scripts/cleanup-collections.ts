import { loadEnvConfig } from "@next/env";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { BSON, MongoClient, type Db } from "mongodb";
import { getMongoConfig } from "@/lib/mongodb-config";
import { operationCollections } from "@/lib/operation-collections";
import { areV2OperationsEnabled } from "@/lib/v2/feature-flag";

// This is a one-time cleanup for stores that never switched to the optional
// operations module. Never derive drop candidates from a prefix or a model list.
const rename = new Map([
  ["v2_organizations", operationCollections.organizations],
  ["v2_locations", operationCollections.locations],
]);
const unused = [
  "v2_audit_logs", "v2_business_lines", "v2_catalog_products", "v2_categories",
  "v2_daily_revenue_facts", "v2_inventory_items", "v2_purchase_receipts",
  "v2_recipe_versions", "v2_recipes", "v2_revenue_entries", "v2_sales_days",
  "v2_sku_prices", "v2_skus",
];

async function snapshot(db: Db, name: string, keep: boolean) {
  const collection = db.collection(name);
  const [records, indexes, options] = await Promise.all([
    collection.find().sort({ _id: 1 }).limit(keep ? 1001 : 1).toArray(),
    collection.listIndexes().toArray(),
    collection.options(),
  ]);
  if (!keep && records.length) throw new Error(`${name} có dữ liệu. Dừng dọn dẹp.`);
  if (records.length > 1000) throw new Error(`${name} vượt giới hạn sao lưu.`);
  return BSON.serialize({ records, indexes, options });
}

export async function cleanupCollections(db: Db, apply = false) {
  if (areV2OperationsEnabled()) throw new Error("Module vận hành đang bật.");
  const collections = await db.listCollections().toArray();
  const names = new Set(collections.map(c => c.name));
  const sources = [...rename.keys(), ...unused].filter(name => names.has(name));
  const pending = await Promise.all(sources.map(async name => {
    const target = rename.get(name);
    if (target && names.has(target)) throw new Error(`Đã tồn tại ${target}. Không ghi đè.`);
    if (collections.find(c => c.name === name)?.type !== "collection") {
      throw new Error(`${name} không phải collection thông thường.`);
    }
    const data = await snapshot(db, name, !!target);
    return { name, target, data };
  }));
  const plan = pending.map(({ name, target, data }) => ({
    name, action: target ?? "drop empty", count: BSON.deserialize(data).records.length,
  }));
  if (!apply || !pending.length) return { plan };

  await mkdir("backups", { recursive: true });
  const backup = await mkdtemp("backups/collections-");
  console.log("Backup", backup);
  for (const { name, data } of pending) {
    const path = `${backup}/${name}.bson`;
    await writeFile(path, data, { mode: 0o600, flag: "wx" });
    if (!(await readFile(path)).equals(data)) throw new Error(`Lỗi sao lưu ${name}.`);
  }
  for (const { name, target, data } of pending) {
    const source = db.collection(name);
    if (target) {
      await source.rename(target, { dropTarget: false });
      if (!Buffer.from(await snapshot(db, target, true)).equals(data)) {
        throw new Error(`Cần đối soát ${target} với bản sao.`);
      }
    } else {
      // Isolate the collection from late writes to its original name first.
      const isolated = await source.rename(`cleanup_${crypto.randomUUID()}`, { dropTarget: false });
      try {
        if (await isolated.findOne({}, { projection: { _id: 1 } })) {
          throw new Error(`${name} vừa phát sinh dữ liệu.`);
        }
        await isolated.drop();
      } catch (error) {
        console.error("Kiểm tra", name, isolated.collectionName);
        await isolated.rename(name, { dropTarget: false });
        throw error;
      }
    }
  }
  return { plan, backup };
}

if (import.meta.main) {
  loadEnvConfig(process.cwd());
  const { uri, dbName } = getMongoConfig();
  const apply = process.argv.includes("--apply");
  if (apply && (dbName !== "snowmilk" || !process.argv.includes("--confirm=snowmilk"))) {
    throw new Error("Cần đúng database snowmilk và --confirm=snowmilk.");
  }
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
  try {
    console.log(apply ? "Apply" : "Dry-run", dbName, await cleanupCollections(client.db(dbName), apply));
  } finally {
    await client.close();
  }
}
