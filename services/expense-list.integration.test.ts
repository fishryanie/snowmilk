import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import mongoose, { Types } from "mongoose";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrateEquipment } from "@/scripts/migrate-equipment";
import { vietnamDayBoundary } from "@/lib/vietnam-date";
import { Expense } from "@/models/Expense";
import { createFinanceSource } from "./finance-source.service";
import { expenseInput, expenseUpdate, readExpenseMonth, saveExpense } from "./expense-list.service";

const example = { date: "2026-12-01", financeSourceId: "operations", description: "Điện", amount: 100 };
test("simple expenses accept a single classification and positive whole amounts", () => {
  expect(expenseInput.parse(example)).toEqual(example);
  for (const invalid of [{ amount: 0 }, { amount: 1.5 }, { date: "2026-02-29" }, { category: "Điện" }, { financeScope: "business" }]) {
    expect(expenseInput.safeParse({ ...example, ...invalid }).success).toBe(false);
  }
  expect(expenseUpdate.safeParse(example).success).toBe(false);
});

const uri = process.env.DB_PERFORMANCE_TEST_MONGODB_URI;
describe.skipIf(!uri)("one expense list (isolated MongoDB)", () => {
  const dbName = "snowmilk_expenses_test_" + crypto.randomUUID().replaceAll("-", "");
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

  test("lists expenses and migrated assets once without adding purchases", async () => {
    const db = mongoose.connection.db!;
    const start = vietnamDayBoundary("2026-12-01");
    const end = vietnamDayBoundary("2026-12-31", true);
    const purchase = await db.collection("purchases").insertOne({ purchaseDate: start, itemName: "Sữa", totalAmount: 400 });
    const asset = await db.collection("equipment").insertOne({
      code: "TS-01", purchaseDate: end, name: "Tủ", totalAmount: 300, quantity: 1, unitPrice: 300,
    });
    const inserted = await db.collection("expenses").insertMany([
      { expenseDate: start, amount: 20, sourcePurchaseId: purchase.insertedId, sourceType: "purchase_sterilization", category: "Tiệt trùng sữa", description: "10 lít", paymentStatus: "unpaid" },
      { expenseDate: start, amount: 50, financeScope: "family", description: "Ăn sáng" },
      { expenseDate: new Date(start.getTime() - 1), amount: 1 },
      { expenseDate: new Date(end.getTime() + 1), amount: 1 },
      { expenseDate: start, amount: 1, financeDirection: "income" },
    ]);
    expect((await readExpenseMonth("2026-12")).rows).toHaveLength(2);
    const directory = await mkdtemp(join(tmpdir(), "snowmilk-expense-test-"));
    try {
      expect(await migrateEquipment(db)).toEqual({ pending: 1, amount: 300 });
      expect(await migrateEquipment(db, true, directory)).toMatchObject({ moved: 1, amount: 300 });
      expect(await migrateEquipment(db, true, directory)).toMatchObject({ pending: 0 });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
    expect(await db.collection("equipment").countDocuments()).toBe(0);
    expect(await db.collection("purchases").countDocuments()).toBe(1);
    const { rows, sources } = await readExpenseMonth("2026-12");
    expect(rows.length).toBe(3);
    expect(rows[0]).toMatchObject({ id: String(asset.insertedId), date: "2026-12-31", financeSourceId: "facilities", amount: 300 });
    expect(rows.find(row => row.origin === "sterilization")).toMatchObject({ financeSourceId: "milk-purchases", unpaid: true });
    expect(rows.find(row => row.amount === 50)?.financeSourceId).toBe("personal");
    expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBe(370);
    expect(sources.some(source => source.id === "milk-shop")).toBe(false);
    await expect(saveExpense({ ...example, id: String(inserted.insertedIds[0]) })).rejects.toMatchObject({ status: 409 });
    expect(await db.collection("expenses").countDocuments()).toBe(6);
  });

  test("quick-created types, edits and date changes keep a single expense entry", async () => {
    const source = await createFinanceSource({ name: "Đi học", scope: "personal", direction: "expense" });
    const id = await saveExpense({ ...example, financeSourceId: source.id, date: "2026-09-30" });
    const month = await readExpenseMonth("2026-09");
    expect(month.sources).toContainEqual({ id: source.id, name: source.name });
    expect(month.rows).toHaveLength(1);
    expect(month.rows[0]).toMatchObject({ id, financeSourceId: source.id });
    const stored = await Expense.collection.findOne({ _id: new Types.ObjectId(id) });
    expect(stored?.category).toBeUndefined();
    expect(stored?.financeScope).toBe("personal");
    await saveExpense({ ...example, id, date: "2026-10-01", amount: 250 });
    expect((await readExpenseMonth("2026-09")).rows).toHaveLength(0);
    expect((await readExpenseMonth("2026-10")).rows).toMatchObject([{ id, financeSourceId: "operations", amount: 250 }]);
    await expect(saveExpense({ ...example, financeSourceId: "milk-shop" })).rejects.toThrow();
  });

  test("editing an outstanding bill preserves its unpaid state until explicitly settled", async () => {
    const { insertedId } = await mongoose.connection.db!.collection("expenses").insertOne({
      expenseDate: vietnamDayBoundary(example.date), paymentStatus: "unpaid", description: "Điện", amount: 50,
    });
    const id = String(insertedId);
    await saveExpense({ ...example, id });
    expect((await Expense.collection.findOne({ _id: insertedId }))?.paymentStatus).toBe("unpaid");
    await saveExpense({ ...example, id, markPaid: true });
    expect((await Expense.collection.findOne({ _id: insertedId }))?.paymentStatus).toBe("paid");
  });
});
