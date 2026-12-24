import { operationCollections } from "@/lib/operation-collections";
import { canonicalJson, sha256Canonical } from "./canonical";
import { LEGACY_SOURCE_COUNT_BASELINE } from "./constants";

export const LEGACY_SOURCE_POLICIES = [
  {
    key: "products",
    collectionName: "products",
    disposition: "migrate",
    canonicalTargets: [
      operationCollections.catalogProducts,
      operationCollections.skus,
      operationCollections.skuPrices,
    ],
  },
  {
    key: "recipes",
    collectionName: "recipes",
    disposition: "migrate",
    canonicalTargets: [operationCollections.recipes, operationCollections.recipeVersions],
  },
  {
    key: "ingredients",
    collectionName: "ingredients",
    disposition: "migrate",
    canonicalTargets: [operationCollections.inventoryItems],
  },
  {
    key: "sales",
    collectionName: "sales",
    disposition: "migrate",
    canonicalTargets: [
      operationCollections.salesDays,
      operationCollections.revenueEntries,
      operationCollections.dailyRevenueFacts,
    ],
  },
  {
    key: "purchases",
    collectionName: "purchases",
    disposition: "preserve_read_only",
    canonicalTargets: [],
  },
  {
    key: "expenses",
    collectionName: "expenses",
    disposition: "preserve_read_only",
    canonicalTargets: [],
  },
  {
    key: "equipment",
    collectionName: "equipment",
    disposition: "preserve_read_only",
    canonicalTargets: [],
  },
] as const;

export type LegacySourceKey = (typeof LEGACY_SOURCE_POLICIES)[number]["key"];
export type LegacySourceDocuments = Record<
  LegacySourceKey,
  readonly Record<string, unknown>[]
>;

function stableRecords(records: readonly Record<string, unknown>[]) {
  return [...records].sort((left, right) =>
    canonicalJson(left).localeCompare(canonicalJson(right)),
  );
}

export function buildLegacySourceManifest(sources: LegacySourceDocuments) {
  return LEGACY_SOURCE_POLICIES.map((policy) => {
    const records = stableRecords(sources[policy.key]);
    return {
      ...policy,
      canonicalTargets: [...policy.canonicalTargets],
      count: records.length,
      checksum: sha256Canonical(records),
    };
  });
}

export function sourceCountsFromManifest(
  manifest: ReturnType<typeof buildLegacySourceManifest>,
) {
  return Object.fromEntries(manifest.map(({ key, count }) => [key, count])) as Record<
    LegacySourceKey,
    number
  >;
}

export function validateLegacySourceManifest(
  manifest: ReturnType<typeof buildLegacySourceManifest>,
) {
  const issues = manifest.flatMap(({ key, collectionName, count }) => {
    const expected = LEGACY_SOURCE_COUNT_BASELINE[key];
    return count >= expected
      ? []
      : [
          {
            severity: "error" as const,
            code: "SOURCE_COUNT_BELOW_BASELINE" as const,
            sourceKey: key,
            collectionName,
            expectedMinimum: expected,
            actual: count,
            message: `${collectionName}: cần ít nhất ${expected} record baseline, nhận ${count}.`,
          },
        ];
  });
  return { issues, canApply: issues.length === 0 };
}
