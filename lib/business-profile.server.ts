import "server-only";

import { operationCollections } from "@/lib/operation-collections";
import { ObjectId } from "mongodb";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import {
  normalizeBusinessProfile,
  type BusinessProfile,
} from "@/lib/business-profile";
import { getMongoClient } from "@/lib/mongo-client";

// This app uses Next's caching model without Cache Components. Cache only the
// public brand profile across requests/instances, never financial data.
const cachedBusinessProfile = unstable_cache(readBusinessProfile, ["business-profile-v1"], {
  revalidate: 60,
});

export const loadBusinessProfile = cache(async function loadBusinessProfile(
  organizationId?: string,
): Promise<BusinessProfile> {
  try {
    return await cachedBusinessProfile(organizationId ?? process.env.STOREFRONT_ORGANIZATION_ID);
  } catch {
    // Branding must not make error pages or PDFs unavailable during rollout.
    return normalizeBusinessProfile();
  }
});

async function readBusinessProfile(organizationId?: string): Promise<BusinessProfile> {
  const { db } = getMongoClient();
  const requestedId =
    organizationId && ObjectId.isValid(organizationId)
      ? new ObjectId(organizationId)
      : null;
  const organization = await db.collection(operationCollections.organizations).findOne(
    {
      ...(requestedId ? { _id: requestedId } : {}),
      isActive: { $ne: false },
    },
    { projection: { profile: 1 }, sort: { createdAt: 1 } },
  );
  return normalizeBusinessProfile(
    organization?.profile as Parameters<typeof normalizeBusinessProfile>[0],
  );
}
