import { isDeepStrictEqual } from 'node:util';
import { ObjectId, type Db, type Document } from 'mongodb';
import { onlineFields } from '../product-catalog';
import { productSchema } from './validation';

const source = 'storefront_products';
const backup = 'storefront_products_before_merge';

const key = (name: string) => name.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');

// Older ordering clients read this name directly. Project only public menu fields.
const menuView = [
  { $match: { storeId: { $type: 'string' }, status: { $in: ['available', 'sold_out', 'hidden'] } } },
  {
    $project: {
      _id: { $ifNull: ['$onlineId', '$_id'] },
      name: 1,
      price: '$sellingPrice',
      category: { $cond: [{ $eq: [{ $ifNull: ['$category', ''] }, ''] }, '$groupName', '$category'] },
      status: { $cond: [{ $eq: ['$isActive', false] }, 'hidden', '$status'] },
      storeId: 1,
      description: 1,
      imageUrl: 1,
      imagePosition: 1,
      badge: 1,
      unit: 1,
      sortOrder: 1,
      toppings: 1,
      maxToppings: 1,
      revision: 1,
      createdAt: 1,
      updatedAt: 1,
    },
  },
];

export async function migrateProducts(db: Db, storeId: string, apply = false, importOnly?: number) {
  const collections = await db.listCollections().toArray();
  const current = collections.find(entry => entry.name === source);
  if (current?.type === 'view') {
    if (!('options' in current) || current.options?.viewOn !== 'products')
      throw new Error('View menu không trỏ tới products.');
    return { alreadyMerged: true };
  }
  const archived = collections.some(entry => entry.name === backup);
  if (archived && current) throw new Error('Đã có bản lưu menu. Kiểm tra trước khi tiếp tục.');
  const products = db.collection('products');
  const legacy = db.collection(archived ? backup : source);
  const before = await products
    .find(
      {},
      {
        projection: {
          name: 1,
          sellingPrice: 1,
          revision: 1,
          onlineId: 1,
          storeId: 1,
          isActive: 1,
          updatedAt: 1,
        },
      },
    )
    .toArray();
  const seen = new Set<string>();
  const changes: { doc: Document; target?: Document }[] = [];
  let merged = 0,
    imported = 0,
    priceDifferences = 0,
    inactive = 0;
  const snapshot = await legacy.find().sort({ _id: 1 }).toArray();
  for (const row of snapshot) {
    if (row.storeId !== storeId) throw new Error('Có món của cửa hàng khác. Dừng để tránh gộp nhầm.');
    if (!(row._id instanceof ObjectId)) throw new Error('Mã món online không hợp lệ.');
    const item = productSchema.strip().parse(row);
    const name = key(item.name);
    if (seen.has(name)) throw new Error(`Trùng tên trên menu: ${item.name}`);
    seen.add(name);
    const linked = before.find(p => row._id.equals(p.onlineId) && p.storeId === storeId);
    if (linked) continue;
    const matches = before.filter(p => p.name && key(p.name) === name);
    const target = matches[0];
    if (
      matches.length > 1 ||
      target?.storeId ||
      target?.onlineId ||
      before.some(p => row._id.equals(p._id) && p !== target)
    ) {
      throw new Error(`Cần kiểm tra liên kết của món: ${item.name}`);
    }
    const now = new Date();
    const doc = {
      ...onlineFields(item),
      storeId,
      onlineId: row._id,
      sellingPrice: item.price,
      revision: Math.max(Number(row.revision ?? 1), Number(target?.revision ?? 0)) + 1,
      updatedAt: now,
    };
    if (target) {
      if (target.sellingPrice !== item.price) priceDifferences++;
      if (target.isActive === false && item.status !== 'hidden') inactive++;
      merged++;
      changes.push({ doc, target });
    } else {
      imported++;
      changes.push({
        doc: {
          ...doc,
          _id: row._id,
          code: `WEB-${row._id}`,
          name: item.name,
          groupName: item.category,
          isActive: true,
          hasCostWarning: true,
          createdAt: row.createdAt ?? now,
        },
      });
    }
  }
  const report = { existing: before.length, merged, imported, priceDifferences, inactive };
  if (!apply) return report;
  if (importOnly !== undefined && (merged || snapshot.length !== importOnly || imported !== importOnly)) {
    throw new Error('Danh mục không còn khớp với số món cần nhập riêng. Hãy kiểm tra lại.');
  }
  if (priceDifferences || inactive) {
    throw new Error('Có chênh lệch giá hoặc trạng thái bán. Hãy thống nhất dữ liệu trước khi chuyển.');
  }
  const inserted: ObjectId[] = [];
  try {
    for (const { doc, target } of changes) {
      if (!target) inserted.push((await products.insertOne(doc)).insertedId);
      else {
        const result = await products.updateOne(
          { _id: target._id, storeId: null, updatedAt: target.updatedAt ?? null },
          { $set: doc },
        );
        if (!result.matchedCount) throw new Error('Danh mục đã thay đổi. Hãy chạy lại.');
      }
    }
    if (current) await legacy.rename(backup);
    try {
      if (
        current &&
        !isDeepStrictEqual(snapshot, await db.collection(backup).find().sort({ _id: 1 }).toArray())
      ) {
        throw new Error('Menu vừa được sửa khi chuyển dữ liệu. Hãy chạy lại.');
      }
      await db.createCollection(source, { viewOn: 'products', pipeline: menuView });
    } catch (error) {
      if (current) await db.collection(backup).rename(source);
      throw error;
    }
  } catch (error) {
    // On a failed import-only cutover, undo only rows inserted by this run that have not been edited.
    for (const id of inserted) {
      const change = changes.find(({ doc }) => id.equals(doc._id));
      if (change) await products.deleteOne({ _id: id, onlineId: id, updatedAt: change.doc.updatedAt });
    }
    throw error;
  }
  return report;
}
