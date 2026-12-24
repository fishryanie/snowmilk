import "server-only";
import { getMongoClient } from "@/lib/mongo-client";
import { zaloPhotoSender, zaloTextSender } from "./client";
import { BotError, ZaloStore } from "./store";

let cached: { token: string; store: ZaloStore } | undefined;
export function getZaloStore() {
  const token = process.env.ZALO_BOT_TOKEN;
  if (!token || !/^\d+:.+$/.test(token)) throw new BotError("Chưa cấu hình Zalo Bot trên server.", 503);
  if (!cached || cached.token !== token) {
    cached = { token, store: new ZaloStore(getMongoClient().db, token.split(":")[0], zaloTextSender(token), zaloPhotoSender(token)) };
  }
  return cached.store;
}
