import { Types } from "mongoose";
import { connectMongo } from "@/lib/mongodb";
import { Location } from "@/models/v2/Location";
import { Organization } from "@/models/v2/Organization";
import { DomainError } from "@/services/v2/errors";

export type V2Actor = {
  userId: string;
  displayName: string;
  source: "user" | "system";
  requestId?: string;
};

export type V2Context = {
  organizationId: Types.ObjectId;
  locationId: Types.ObjectId;
  actor: V2Actor;
};

function toObjectId(value: string, label: string) {
  if (!Types.ObjectId.isValid(value)) {
    throw new DomainError(`${label} không hợp lệ.`, 422, "INVALID_OBJECT_ID");
  }
  return new Types.ObjectId(value);
}

export async function getV2Context(request: Request): Promise<V2Context> {
  await connectMongo();
  const configuredId = process.env.STOREFRONT_ORGANIZATION_ID?.trim();
  const organization = await Organization.findOne({
    ...(configuredId ? { _id: toObjectId(configuredId, "organizationId") } : {}),
    isActive: { $ne: false },
  }).sort({ createdAt: 1 }).select("_id").lean();
  if (!organization) {
    throw new DomainError("Chưa có tổ chức đang hoạt động.", 503, "NO_ORGANIZATION");
  }

  const requested = request.headers.get("x-location-id");
  const location = await Location.findOne({
    organizationId: organization._id,
    ...(requested ? { _id: toObjectId(requested, "locationId") } : {}),
    isActive: { $ne: false },
  }).sort({ isDefault: -1, createdAt: 1 }).select("_id").lean();
  if (!location) {
    throw new DomainError("Không tìm thấy điểm bán đang hoạt động.", 404, "NO_LOCATION");
  }
  return {
    organizationId: organization._id,
    locationId: location._id,
    actor: { userId: "system", displayName: "Hệ thống", source: "system" },
  };
}

export function id(value: string, label = "id") {
  return toObjectId(value, label);
}

export function parseBusinessDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new DomainError(
      "Ngày kinh doanh phải có định dạng YYYY-MM-DD.",
      422,
      "INVALID_BUSINESS_DATE",
    );
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new DomainError(
      "Ngày kinh doanh không tồn tại.",
      422,
      "INVALID_BUSINESS_DATE",
    );
  }
  return value;
}
