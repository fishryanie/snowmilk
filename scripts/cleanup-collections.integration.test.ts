import { describe, expect, test } from "bun:test";
import { readFile, rm } from "node:fs/promises";
import { BSON, MongoClient } from "mongodb";
import mongoose from "mongoose";
import { Recipe } from "@/models/v2/Recipe";
import { cleanupCollections } from "./cleanup-collections";

const uri = process.env.DB_PERFORMANCE_TEST_MONGODB_URI;
describe.skipIf(!uri)("collection cleanup on isolated MongoDB", () => {
  test("refuses conflicts and populated candidates, preserves indexes and can run twice", async () => {
    if (!uri?.startsWith("mongodb://127.0.0.1:27030/")) throw new Error("Use local test MongoDB.");
    const client = new MongoClient(uri);
    const db = client.db(`cleanup_test_${crypto.randomUUID()}`);
    try {
      const names = async () => (await db.listCollections().toArray()).map(c => c.name).sort();
      const org = db.collection("v2_organizations");
      const { insertedId } = await org.insertOne({ code: "SHOP" });
      await org.createIndex({ code: 1 }, { unique: true });
      await db.collection("v2_locations").insertOne({ organizationId: insertedId });
      await db.createCollection("v2_unrelated");
      await db.createCollection("recipes");
      await db.createCollection("organizations");
      await expect(cleanupCollections(db, true)).rejects.toThrow("Không ghi đè");
      await db.collection("organizations").drop();
      const recipes = db.collection("v2_recipes");
      await recipes.insertOne({ code: "keep" });
      await expect(cleanupCollections(db, true)).rejects.toThrow("có dữ liệu");
      expect(await recipes.countDocuments()).toBe(1);
      await recipes.deleteOne({ code: "keep" });
      const before = await names();
      expect((await cleanupCollections(db)).plan).toHaveLength(3);
      expect(await names()).toEqual(before);
      const { backup } = await cleanupCollections(db, true);
      if (!backup) throw new Error("Missing test backup.");
      try {
        const saved = BSON.deserialize(await readFile(`${backup}/v2_organizations.bson`));
        expect(saved.records[0]._id.equals(insertedId)).toBe(true);
      } finally {
        await rm(backup, { recursive: true });
      }
      expect(await names()).toEqual(["locations", "organizations", "recipes", "v2_unrelated"]);
      expect(await db.collection("organizations").indexExists("code_1")).toBe(true);
      expect(await db.collection("locations").countDocuments({ organizationId: insertedId })).toBe(1);
      expect((await cleanupCollections(db, true)).plan).toEqual([]);

      // Registering a disabled model and querying it must not recreate an empty namespace.
      const connection = await mongoose.createConnection(uri, { dbName: db.databaseName }).asPromise();
      try {
        const model = connection.model("CatalogRecipeTest", Recipe.schema);
        await model.init();
        await model.findOne().lean();
        expect(await names()).not.toContain("catalog_recipes");
      } finally {
        await connection.close();
      }
    } finally {
      await db.dropDatabase();
      await client.close();
    }
  });
});
