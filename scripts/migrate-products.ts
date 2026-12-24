import nextEnv from '@next/env';
import { MongoClient, MongoServerError } from 'mongodb';
import { getMongoConfig } from '../lib/mongodb-config';
import { catalogStoreId } from '../lib/product-catalog';
import { migrateProducts } from '../lib/storefront-core/migrate-products';

nextEnv.loadEnvConfig(process.cwd());
const { uri, dbName } = getMongoConfig();
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 6000 });
const apply = process.argv.includes('--apply');
const count = process.argv.find(arg => arg.startsWith('--import-only='))?.split('=')[1];
try {
  console.log(apply ? 'Đang hợp nhất sản phẩm' : 'Chạy thử, không ghi dữ liệu');
  console.log(
    await migrateProducts(
      client.db(dbName),
      catalogStoreId(),
      apply,
      count === undefined ? undefined : Number(count),
    ),
  );
} catch (error) {
  if (error instanceof MongoServerError) {
    const reason = error.message
      .replace(/mongodb(\+srv)?:\/\/\S+/gi, '[uri]')
      .split('{')[0]
      .slice(0, 135);
    console.error(error.name, error.code, error.codeName, reason);
  } else
    console.error(error instanceof Error && error.name === 'Error' ? error.message : (error as Error).name);
  process.exitCode = 1;
} finally {
  await client.close();
}
