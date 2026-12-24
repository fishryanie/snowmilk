// Keep catalog recipes and sales postings separate from recipes and revenueentries.
export const operationCollections = {
  organizations: "organizations",
  locations: "locations",
  businessLines: "business_lines",
  categories: "categories",
  catalogProducts: "catalog_products",
  skus: "skus",
  skuPrices: "sku_prices",
  purchaseReceipts: "purchase_receipts",
  recipes: "catalog_recipes",
  inventoryItems: "inventory_items",
  recipeVersions: "recipe_versions",
  salesDays: "sales_days",
  revenueEntries: "sales_revenue_entries",
  dailyRevenueFacts: "daily_revenue_facts",
  auditLogs: "audit_logs",
  migrationRuns: "migration_runs",
} as const;
