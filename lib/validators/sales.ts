import { z } from "zod";
import { isVietnamDateKey } from "@/lib/vietnam-date";

const money = z.number().int().min(0).max(1_000_000_000_000);

export const dailySaleSchema = z.strictObject({
  saleDate: z.string().refine(isVietnamDateKey, "Ngày thu không hợp lệ"),
  cashReceived: money,
  bankTransferReceived: money,
  financeSourceId: z.string().trim().min(1).max(64),
});

export const updateDailySaleSchema = dailySaleSchema.extend({
  saleId: z.string().regex(/^[a-f\d]{24}$/i),
  originalSaleDate: z.iso.datetime({ precision: 3 }),
});
