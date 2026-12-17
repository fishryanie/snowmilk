import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import mongoose from "mongoose";
import { migrateFinanceSources } from "@/scripts/migrate-finance-sources";
import {
  createFinanceSource, deleteExpenseGroup, listFinanceSources, renameExpenseGroup,
  resolveFinanceSource, setExpenseComparison,
} from "./finance-source.service";

const uri = process.env.DB_PERFORMANCE_TEST_MONGODB_URI;
describe.skipIf(!uri)("expense groups (isolated MongoDB)", () => {
  const dbName = "snowmilk_groups_test_" + crypto.randomUUID().replaceAll("-", "");
  const create = (name: string) => createFinanceSource({ direction: "expense", scope: "personal", name });

  beforeAll(async () => {
    if (!uri?.startsWith("mongodb://127.0.0.1:27030/") || mongoose.connection.readyState !== 0) {
      throw new Error("Only an isolated test connection is allowed.");
    }
    await mongoose.connect(uri, { dbName });
    globalThis.mongooseCache!.connection = mongoose;
  });
  afterAll(async () => {
    if (mongoose.connection.name !== dbName) return;
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    globalThis.mongooseCache!.connection = null;
  });

  test("renamed defaults retain identity, comparisons and names across migration", async () => {
    await renameExpenseGroup("operations", "Chi tiệm");
    await setExpenseComparison("operations", "milk-shop");
    await renameExpenseGroup("operations", "  Chi   chung ");
    await migrateFinanceSources(mongoose.connection.db!, true);
    expect(await resolveFinanceSource("operations", "expense")).toMatchObject({
      name: "Chi chung", scope: "business", comparisonIncomeId: "milk-shop",
    });
    await expect(deleteExpenseGroup("operations")).rejects.toMatchObject({ status: 409 });
    await expect(renameExpenseGroup("milk-shop", "Khác")).rejects.toMatchObject({ status: 404 });
  });

  test("protects private groups, rejects duplicates and removes only unused groups", async () => {
    const group = await create("Con");
    await create("Học phí");
    await expect(renameExpenseGroup(group.id, "  HỌC  PHÍ ")).rejects.toMatchObject({ status: 409 });
    await expect(renameExpenseGroup(group.id, "Cá nhân")).rejects.toMatchObject({ status: 409 });
    expect(await renameExpenseGroup(group.id, "Con cái")).toMatchObject({ ...group, name: "Con cái" });
    expect((await listFinanceSources(false)).some(({ id }) => id === group.id)).toBe(false);
    await deleteExpenseGroup(group.id);
    await expect(renameExpenseGroup(group.id, "Con")).rejects.toMatchObject({ status: 404 });
    expect((await listFinanceSources(true)).some(({ id }) => id === group.id)).toBe(false);
  });

  for (const collection of ["expenses", "fixedexpenses"]) {
    test(`preserves groups referenced by ${collection}`, async () => {
      const { id } = await create(collection);
      await mongoose.connection.db!.collection(collection).insertOne({ financeSourceId: id });
      await renameExpenseGroup(id, "New " + collection);
      await expect(deleteExpenseGroup(id)).rejects.toMatchObject({ status: 409 });
      expect(await resolveFinanceSource(id, "expense")).toMatchObject({ name: "New " + collection });
    });
  }
});
