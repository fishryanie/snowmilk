import "server-only";

import { MongoClient } from "mongodb";
import { getMongoConfig } from "@/lib/mongodb-config";

type MongoClientCache = {
  client: MongoClient | null;
};

declare global {
  var mongoClientCache: MongoClientCache | undefined;
}

const cache = global.mongoClientCache ?? { client: null };
global.mongoClientCache = cache;

export function getMongoClient() {
  const { uri, dbName } = getMongoConfig();
  cache.client ??= new MongoClient(uri, {
    appName: "snowmilk",
    serverSelectionTimeoutMS: 5_000,
  });

  return {
    client: cache.client,
    db: cache.client.db(dbName),
  };
}
