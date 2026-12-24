import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { MongoClient, ObjectId, type Db } from "mongodb";
import {
  cumulativeSalesPipeline,
  expenseFacetPipeline,
  investmentFacetPipeline,
  type CumulativeSalesSummary,
  type ExpenseFacet,
  type InvestmentFacet,
} from "./dashboard-queries";
import { buildSellerEstimator } from "./calculations/best-sellers";
import { migrateFinanceSources } from "../scripts/migrate-finance-sources";
import { buildFinanceReport } from "./finance-report";
import { defaultSources } from "./finance-sources";
import { calculateOwnerInvestmentTotal } from "./investment-total";
import { dbReadIndexes } from "./db-read-indexes";
import { vietnamDayBoundary } from "./vietnam-date";

// Never use the application's Atlas credentials for fixtures.
const uri = process.env.DB_PERFORMANCE_TEST_MONGODB_URI;
describe.skipIf(!uri)("dashboard aggregates and read indexes (isolated MongoDB)", () => {
  let client: MongoClient;
  let db: Db;
  const dbName = `snowmilk_query_test_${crypto.randomUUID().replaceAll("-", "")}`;
  const range = { $gte: vietnamDayBoundary("2026-10-01"), $lte: vietnamDayBoundary("2026-10-13", true) };

  beforeAll(async () => {
    if (!uri || !/^mongodb:\/\/127\.0\.0\.1:27030\//.test(uri)) {
      throw new Error("Only the dedicated localhost:27030 test database is allowed.");
    }
    client = new MongoClient(uri);
    await client.connect();
    db = client.db(dbName);
  });
  beforeEach(async () => {
    for (const name of ["purchases", "expenses", "revenueentries", "ingredients", "fixedexpenses", "financesources", "revenues"]) {
      await db.collection(name).deleteMany({});
    }
  });
  afterAll(async () => {
    if (db) {
      if (db.databaseName !== dbName) throw new Error("Refusing to clean up another database.");
      await db.dropDatabase();
    }
    await client?.close();
  });

  test("empty collections return empty period rows and no invented revenue", async () => {
    const [finance] = await db.collection("purchases")
      .aggregate<InvestmentFacet>(investmentFacetPipeline(range)).toArray();
    expect(finance).toEqual({ period: [], investments: [], summary: [] });
    expect(await db.collection("revenueentries").aggregate(cumulativeSalesPipeline).toArray()).toEqual([]);
  });

  test("reuses period purchases for dishes and flavors, including both date boundaries", async () => {
    const cup = {
      purchaseDate: range.$gte, costUnit: "Cái", itemCode: "BB001",
      itemName: "Ly M", packageCount: 2, packageQuantity: 50, totalAmount: 100,
    };
    const purchases = db.collection("purchases");
    await purchases.insertMany([
      { ...cup, convertedQuantity: 0 },
      { ...cup, purchaseDate: range.$lte, itemName: "Ly size M", costUnit: "cái", convertedQuantity: 50 },
      { ...cup, itemCode: "MUA-LE", itemName: "Ly M", convertedQuantity: 20 },
      { ...cup, itemCode: "MUA-LE", itemName: "Nắp", convertedQuantity: 500 },
      { ...cup, costUnit: "bộ", convertedQuantity: 10 },
      { ...cup, itemCode: "TP001", itemName: "Oreo", costUnit: "kg", convertedQuantity: 2 },
      { ...cup, purchaseDate: vietnamDayBoundary("2026-10-14"), convertedQuantity: 800 },
    ]);
    const [facet] = await purchases.aggregate<InvestmentFacet>(investmentFacetPipeline(range)).toArray();
    expect(facet.period).toHaveLength(6);
    expect(facet.summary[0].total).toBe(700);
    const estimate = buildSellerEstimator([{
      name: "Sữa tuyết Oreo - M",
      packagingItems: [{ ingredientCode: "BB001", ingredientName: "Ly M", quantity: 1, costUnit: "cái" }],
      ingredientItems: [{ ingredientCode: "TP001", itemName: "Oreo", quantity: 20, unit: "g" }],
    }]);
    expect(estimate(facet.period)).toEqual({
      bestSellers: [{ rank: 1, name: "Sữa tuyết", unit: "ly", quantity: 170 }],
      snowFlavors: [{ rank: 1, name: "Oreo", unit: "ly", quantity: 100 }],
    });
  });

  test("keeps legacy paid defaults and unpaid expenses distinct", async () => {
    await db.collection("expenses").insertMany([
      { expenseDate: range.$gte, amount: 100, fundingSource: "sales_revenue", paymentStatus: "paid" },
      { expenseDate: range.$gte, amount: 200, fundingSource: "sales_revenue", paymentStatus: "unpaid" },
      { expenseDate: range.$lte, amount: 300, fundingSource: "sales_revenue", paymentStatus: null },
      { expenseDate: new Date("2026-09-01"), amount: 400 },
      { expenseDate: range.$gte, amount: 500, fundingSource: null, paymentStatus: "unpaid", accountingTreatment: "inventory_cost" },
      { expenseDate: range.$gte, amount: 600, financeScope: "personal", paymentStatus: "paid" },
      { expenseDate: range.$gte, amount: 700, financeScope: "family", financeDirection: "income" },
      { expenseDate: range.$gte, amount: 90, financeScope: "business", paymentStatus: "paid" },
    ]);
    const [facet] = await db.collection("expenses")
      .aggregate<ExpenseFacet>(expenseFacetPipeline(range)).toArray();
    expect(facet.summary[0]).toMatchObject({ total: 890, salesFundedTotal: 400 });
    expect(facet.period).toHaveLength(6);
    expect(facet.period.find((row) => row.amount === 500)?.accountingTreatment).toBe("inventory_cost");
  });

  test("uses personal payment dates and includes legacy family records in cash flow", async () => {
    const before = vietnamDayBoundary("2026-09-30");
    const after = vietnamDayBoundary("2026-10-14");
    const expenses = db.collection("expenses");
    await expenses.insertMany([
      { expenseDate: range.$gte, financeScope: "personal", financeDirection: "income", amount: 1000 },
      { expenseDate: range.$lte, financeScope: "family", financeDirection: "income", amount: 700 },
      { expenseDate: before, paidAt: range.$lte, financeScope: "family", paymentStatus: "paid", amount: 200 },
      { expenseDate: range.$gte, financeScope: "personal", amount: 100 },
      { expenseDate: range.$gte, financeScope: "personal", paymentStatus: "unpaid", amount: 800 },
      { expenseDate: range.$gte, paidAt: after, financeScope: "personal", paymentStatus: "paid", amount: 300 },
      { expenseDate: range.$gte, financeScope: "business", paymentStatus: "paid", amount: 900 },
    ]);
    const [facet] = await expenses.aggregate<ExpenseFacet>(expenseFacetPipeline(range)).toArray();
    const report = buildFinanceReport({
      from: "2026-10-01", to: "2026-10-13", sources: defaultSources, expenses: facet.period,
      revenues: [], purchases: [],
    });
    expect(report.kpis).toMatchObject({ revenue: 0, expenseTotal: 2100, cashOut: 1200, outstandingExpenseTotal: 1100 });
    expect(facet.summary[0].total).toBe(900);
    expect(report.bySource.find((item) => item.id === "personal")?.amount).toBe(1200);
  });

  test("source migration classifies once and atomically moves old income out of expenses", async () => {
    const expenses = db.collection("expenses");
    const receipt = new ObjectId();
    await expenses.insertMany([
      { _id: receipt, financeDirection: "income", financeScope: "family", amount: 120,
        expenseDate: range.$gte, description: "Lương tháng", category: "Lương" },
      { financeScope: "family", amount: 75, expenseDate: range.$lte },
      { category: "Sửa chữa", amount: 50, expenseDate: range.$gte },
    ]);
    await db.collection("fixedexpenses").insertOne({ facility: true, financeScope: "business" });
    const plan = { newSources: 5, expenses: 2, schedules: 1, receipts: 1 };
    expect(await migrateFinanceSources(db)).toEqual(plan);
    expect(await expenses.countDocuments()).toBe(3);
    expect(await migrateFinanceSources(db, true)).toEqual(plan);
    expect(await migrateFinanceSources(db, true)).toEqual({ newSources: 0, expenses: 0, schedules: 0, receipts: 0 });
    expect(await expenses.countDocuments()).toBe(2);
    expect(await expenses.findOne({ financeSourceId: "personal" })).toMatchObject({ amount: 75 });
    expect(await expenses.findOne({ financeSourceId: "facilities" })).toMatchObject({ amount: 50 });
    expect(await db.collection("fixedexpenses").findOne({})).toMatchObject({ financeSourceId: "facilities" });
    expect(await db.collection("revenues").findOne({ _id: receipt })).toMatchObject({
      financeSourceId: "personal-income", financeScope: "personal", amount: 120, revenueDate: range.$gte,
    });
    const [result] = await expenses.aggregate<ExpenseFacet>(expenseFacetPipeline(range)).toArray();
    expect(result.period.map((row) => row.amount).sort()).toEqual([50, 75]);
    expect(result.summary[0].total).toBe(50);
  });

  test("preserves owner investment when claimed sources change funding or are deleted", async () => {
    const owner = new ObjectId();
    const claimed = new ObjectId();
    const rows = [
      { _id: owner, purchaseDate: range.$gte, totalAmount: 100, fundingSource: "owner_capital" },
      { _id: claimed, purchaseDate: range.$gte, totalAmount: 200, fundingSource: "sales_revenue" },
      { _id: new ObjectId(), purchaseDate: new Date("2026-09-01"), totalAmount: 300 },
      { _id: new ObjectId(), purchaseDate: range.$lte, totalAmount: 400, fundingSource: null },
      { _id: new ObjectId(), purchaseDate: range.$lte, totalAmount: 500, fundingSource: "loan" },
    ];
    await db.collection("purchases").insertMany(rows);
    const [facet] = await db.collection("purchases")
      .aggregate<InvestmentFacet>(investmentFacetPipeline(range)).toArray();
    expect(facet.summary[0]).toMatchObject({ total: 1500, salesFundedTotal: 200 });
    expect(facet.period).toHaveLength(4);
    const claims = [
      { sourceId: String(owner), sourceType: "purchase" as const, amount: 100 },
      { sourceId: String(claimed), sourceType: "purchase" as const, amount: 200 },
      { sourceId: String(new ObjectId()), sourceType: "purchase" as const, amount: 50 },
    ];
    const toInvestment = (row: InvestmentFacet["investments"][number]) => ({
      id: String(row._id), amount: row.totalAmount, fundingSource: row.fundingSource,
    });
    const original = calculateOwnerInvestmentTotal({ purchases: rows.map(toInvestment), equipment: [], claims });
    expect(calculateOwnerInvestmentTotal({ purchases: facet.investments.map(toInvestment), equipment: [], claims })).toBe(original);
    expect(original).toBe(1050);
  });

  test("revenue comes directly from the two amounts, ignoring stale computed values", async () => {
    await db.collection("revenueentries").insertMany([
      { financeSourceId: "milk-shop", saleDate: new Date("2026-10-01T17:00:00Z"), cashReceived: 60, bankTransferReceived: 40, netRevenue: 999 },
      { financeSourceId: "milk-shop", saleDate: new Date("2026-10-02T17:00:00Z"), cashReceived: 10, bankTransferReceived: 20 },
      { financeSourceId: "eboost-salary", saleDate: range.$gte, cashReceived: 1000, bankTransferReceived: 20 },
      { financeSourceId: "milk-shop", saleDate: new Date("2026-10-03T17:00:00Z"), cashReceived: 0, bankTransferReceived: 0 },
    ]);
    const [summary] = await db.collection("revenueentries").aggregate<CumulativeSalesSummary>(cumulativeSalesPipeline).toArray();
    expect(summary).toMatchObject({ totalRevenue: 130 });
  });

  test("purchase history returns the same ordered rows without a blocking sort", async () => {
    await db.collection("purchases").insertMany(Array.from({ length: 400 }, (_, index) => ({
      purchaseDate: new Date(Date.UTC(2026, 9, 1 + index % 10)),
      createdAt: new Date(Date.UTC(2026, 9, 1, 0, index)),
      totalAmount: index,
    })));
    const query = () => db.collection("purchases").find().sort({ purchaseDate: -1, createdAt: -1 }).limit(25);
    const before = await query().toArray();
    const index = dbReadIndexes.purchases[0];
    await db.collection("purchases").createIndex(index.key, { name: index.name });
    expect(await query().toArray()).toEqual(before);
    const explanation = await query().explain("executionStats");
    expect(JSON.stringify(explanation.queryPlanner.winningPlan)).not.toContain('"stage":"SORT"');
    expect(explanation.executionStats.totalDocsExamined).toBe(25);
  });
});
