import assert from 'node:assert/strict';
import { MongoClient, ObjectId } from 'mongodb';
import { connectMongo } from '../lib/mongodb';
import { migrateProducts } from '../lib/storefront-core/migrate-products';
import { CommerceStore } from '../lib/storefront-core/store';
import { onlineFields } from '../lib/product-catalog';
import { productOnboardingSchema } from '../lib/validators/product-onboarding';
import {
  createOnboardedProduct,
  loadProductOnboardingData,
  updateOnboardedProduct,
} from '../services/product-onboarding.service';
import { resourceSchemas } from '../lib/validators/resources';
import { changeProductGroup } from '../services/product-groups.service';
import { DEFAULT_PRODUCT_GROUP } from '../lib/product-groups';
import { createResource, deleteResource, listResources, updateResource, recalculateProductCosts } from '../services/resource.service';

const uri = 'mongodb://127.0.0.1:27030/?directConnection=true';
const dbName = 'snowmilk_menu_test_' + crypto.randomUUID().replaceAll('-', '');
Object.assign(process.env, {
  MONGODB_URI: uri,
  MONGODB_DB_NAME: dbName,
  STOREFRONT_STORE_ID: 'test-shop',
  MONGODB_USERNAME: '',
  MONGODB_PASSWORD: '',
});
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 3000 });
const db = client.db(dbName);
const store = new CommerceStore(db, client, 'test-shop');
const oldMenu = db.collection('storefront_products');
const products = db.collection('products');
const onlineId = new ObjectId();
const recipeId = new ObjectId();
const milk = new ObjectId();
const cup = new ObjectId();
const online = onlineFields({
  status: 'available',
  imageUrl: '/images/milk-jar.svg',
  badge: 'Mới',
  category: 'Đồ uống',
  maxToppings: null,
  toppings: [{ name: 'Thạch', id: 'jelly', price: 2000, available: true }],
});
const item = {
  ...online,
  _id: onlineId,
  storeId: store.storeId,
  name: 'Sữa tươi',
  price: 22000,
  revision: 1,
};
const mongo = await connectMongo();
try {
  assert.equal(mongo.connection.name, dbName);
  await Promise.all(Object.values(mongo.models).map(model => model.init()));
  await products.insertOne({
    _id: recipeId,
    code: 'SP-001',
    name: 'Sữa Tươi',
    groupName: 'Sữa',
    recipeCode: 'old',
    sellingPrice: 20000,
    fullCost: 6500,
    isActive: true,
    note: 'private',
  });
  await oldMenu.insertMany([item, { ...item, _id: new ObjectId(), name: 'Flan' }]);
  const report = await migrateProducts(db, store.storeId);
  assert.deepEqual(report, { existing: 1, merged: 1, imported: 1, priceDifferences: 1, inactive: 0 });
  assert.equal(await products.countDocuments(), 1);
  await assert.rejects(migrateProducts(db, store.storeId, true, 2), /nhập riêng/);
  await assert.rejects(migrateProducts(db, store.storeId, true), /chênh lệch/);
  await products.updateOne({ _id: recipeId }, { $set: { sellingPrice: 22000 } });
  await migrateProducts(db, store.storeId, true);
  assert.deepEqual(await migrateProducts(db, store.storeId, true), { alreadyMerged: true });
  assert.equal(await products.countDocuments(), 2);
  assert.equal(await db.collection('storefront_products_before_merge').countDocuments(), 2);
  assert.equal((await products.findOne({ _id: recipeId }))?.fullCost, 6500);
  const published = await oldMenu.findOne({ _id: onlineId });
  assert.equal(published?.price, 22000);
  assert.equal(published?.note, undefined);
  assert.equal(published?.fullCost, undefined);
  const cart = [{ productId: String(onlineId), toppingIds: ['jelly'], quantity: 1 }];
  assert.equal((await store.quote(cart)).total, 24000);
  assert.equal((await store.catalog()).products.length, 2);
  const form = productOnboardingSchema.parse({
    name: 'Sữa Tươi',
    online,
    groupName: 'Sữa',
    sellingPrice: 25000,
    expectedRevision: 2,
    deferCost: true,
    ingredientItems: [],
    packagingItems: [],
  });
  const saved = await updateOnboardedProduct(String(recipeId), form);
  assert.equal(saved.recipeCode, 'old');
  assert.equal(saved.fullCost, 6500);
  assert.equal(saved.revision, 3);
  assert.equal((await oldMenu.findOne({ _id: onlineId }))?.price, 25000);
  assert.equal((await store.quote(cart)).total, 27000);
  await assert.rejects(updateOnboardedProduct(String(recipeId), form), { status: 409 });
  await assert.rejects(deleteResource('products', String(recipeId), 2), { status: 409 });
  await db.collection('ingredients').insertMany([
    {
      _id: milk,
      code: 'RAW-1',
      name: 'Sữa',
      category: 'Nguyên liệu',
      costUnit: 'ml',
      averageUnitCost: 20,
      isActive: true,
    },
    {
      _id: cup,
      code: 'PK-1',
      name: 'Ly',
      category: 'Bao bì',
      costUnit: 'cái',
      averageUnitCost: 500,
      isActive: true,
    },
  ]);
  const costForm = productOnboardingSchema.parse({
    ...form,
    expectedRevision: 3,
    deferCost: false,
    ingredientItems: [{ ingredientId: String(milk), unit: 'ml', quantity: 200 }],
    packagingItems: [{ source: 'existing', ingredientId: String(cup), quantity: 1 }],
  });
  const costed = await updateOnboardedProduct(String(recipeId), costForm);
  assert.equal(costed.milkCost, 4000);
  assert.equal(costed.packagingCost, 500);
  assert.ok(costed.fullCost >= 4500);
  assert.equal(costed.toppings[0].id, 'jelly');
  assert.equal(costed.imageUrl, online.imageUrl);
  assert.equal(costed.maxToppings, null);
  assert.equal((await store.quote(cart)).total, 27000);
  const hidden = await updateOnboardedProduct(String(recipeId), {
    ...costForm,
    expectedRevision: 4,
    isActive: false,
  });
  assert.equal((await store.quote(cart)).valid, false);
  assert.equal((await oldMenu.findOne({ _id: onlineId }))?.status, 'hidden');
  assert.equal((await store.catalog()).products.length, 1);
  const created = await createOnboardedProduct({
    ...costForm,
    name: 'Sữa mới',
    groupName: 'Nhóm mới',
    online: { ...online, category: '' },
  });
  const data = await loadProductOnboardingData();
  assert.ok(data.groups.includes('Nhóm mới'));
  assert.ok(!data.groups.includes(DEFAULT_PRODUCT_GROUP));
  assert.equal(
    (await store.catalog()).products.find(p => p.id === String(created._id))?.category,
    'Nhóm mới',
  );
  assert.equal((await oldMenu.findOne({ _id: created._id }))?.category, 'Nhóm mới');
  if ((await db.admin().command({ hello: 1 })).setName) {
    await changeProductGroup({ action: 'create', name: 'Trà   trái cây' });
    assert.ok((await loadProductOnboardingData()).groups.includes('Trà trái cây'));
    await assert.rejects(changeProductGroup({ action: 'create', name: 'TRA TRAI CAY' }), { status: 409 });
    await changeProductGroup({ action: 'create', name: DEFAULT_PRODUCT_GROUP });
    assert.ok((await loadProductOnboardingData()).groups.includes(DEFAULT_PRODUCT_GROUP));
    await changeProductGroup({ action: 'delete', previous: DEFAULT_PRODUCT_GROUP });
    assert.ok(!(await loadProductOnboardingData()).groups.includes(DEFAULT_PRODUCT_GROUP));
    await assert.rejects(changeProductGroup({ action: 'delete', previous: 'Nhóm mới' }), { status: 409 });
    await assert.rejects(changeProductGroup({ action: 'rename', previous: 'Nhóm mới', name: 'Sữa' }), { status: 409 });
    await changeProductGroup({ action: 'delete', previous: 'Trà trái cây' });
    const renamed = await changeProductGroup({ action: 'rename', previous: 'Nhóm mới', name: 'Trà' });
    assert.equal(renamed.affected, 1);
    const after = await products.findOne({ _id: created._id });
    assert.equal(after?.groupName, 'Trà');
    assert.equal(after?.revision, created.revision + 1);
    assert.equal(after?.sellingPrice, created.sellingPrice);
    assert.equal(after?.fullCost, created.fullCost);
    assert.equal((await oldMenu.findOne({ _id: created._id }))?.category, 'Trà');
    assert.ok(!(await loadProductOnboardingData()).groups.includes('Nhóm mới'));
    await products.updateOne({ _id: created._id }, { $set: { groupName: 'Chỉ trên sản phẩm' } });
    await changeProductGroup({ action: 'rename', previous: 'Chỉ trên sản phẩm', name: 'Sữa chua' });
    assert.equal((await products.findOne({ _id: created._id }))?.groupName, 'Sữa chua');
    console.log('PASS: group creation, collisions, renaming, product-only groups and protected deletion');
  }
  const sugar = await createResource('ingredients', resourceSchemas.ingredients.parse({
    name: 'Đường', category: 'Nguyên liệu', costUnit: 'kg', purchaseUnit: 'gói', packageQuantity: 1,
  }));
  const formula = resourceSchemas.ingredients.parse({
    category: 'Bán thành phẩm', name: 'Sữa nền', yieldQuantity: 800, costUnit: 'ml',
    components: [
      { ingredientId: String(milk), unit: 'lít', quantity: 1 },
      { ingredientId: String(sugar._id), unit: 'g', quantity: 100 },
    ],
  });
  const base = await createResource('ingredients', formula);
  assert.equal(base.code, 'BTP001');
  assert.equal(base.averageUnitCost, 25);
  assert.equal(base.hasCostWarning, true);
  assert.ok(!(await listResources('ingredients')).some(row => row.code === 'BTP001'));
  assert.ok((await listResources('ingredients', { batchCatalog: true })).some(row => row.code === 'BTP001'));
  const purchase = resourceSchemas.purchases.parse({
    source: 'existing', ingredientId: String(sugar._id), purchaseDate: new Date(),
    packageCount: 1, totalAmount: 40000,
  });
  await assert.rejects(createResource('purchases', { ...purchase, ingredientId: String(base._id) }), { status: 422 });
  const powderInput = resourceSchemas.ingredients.parse({
    name: 'Matcha', category: 'Nguyên liệu', costUnit: 'g', purchaseUnit: 'Gói',
    packageQuantity: 500, referencePackagePrice: 365000,
  });
  const powder = await createResource('ingredients', powderInput);
  assert.equal(powder.averageUnitCost, 730);
  const flavored = await createResource('ingredients', {
    ...formula, name: 'Nền Matcha', yieldQuantity: 100,
    components: [
      { ingredientId: String(base._id), unit: 'ml', quantity: 100 },
      { ingredientId: String(powder._id), unit: 'g', quantity: 10 },
    ],
  });
  assert.equal(flavored.hasCostWarning, true);
  for (const input of [base, flavored]) {
    await assert.rejects(updateResource('ingredients', String(base._id), {
      ...formula, components: [{ ingredientId: String(input._id), unit: 'ml', quantity: 50 }],
    }), { status: 422 });
  }
  await assert.rejects(deleteResource('ingredients', String(base._id)), { status: 409 });
  const matcha = await createOnboardedProduct({
    ...costForm, name: 'Matcha ly',
    ingredientItems: [{ ingredientId: String(flavored._id), unit: 'ml', quantity: 100 }],
  });
  const readMatcha = () => products.findOne({ _id: matcha._id });
  assert.equal(matcha.fullCost, 10300);
  assert.equal(matcha.hasCostWarning, true);
  const drink = await createOnboardedProduct({
    ...costForm, name: 'Sữa nền ly',
    ingredientItems: [{ ingredientId: String(base._id), unit: 'ml', quantity: 200 }],
  });
  const readDrink = () => products.findOne({ _id: drink._id });
  assert.equal(drink.fullCost, 5500);
  assert.equal(drink.hasCostWarning, true);
  assert.equal(drink.extraCost, undefined);
  assert.equal(drink.milkMl, undefined);
  await products.updateOne({ _id: drink._id }, { $set: { extraCost: 1375, milkMl: 500 } });
  const bought = await createResource('purchases', purchase);
  assert.equal((await readMatcha())?.fullCost, 10800);
  assert.equal((await readMatcha())?.hasCostWarning, false);
  assert.equal((await readDrink())?.extraCost, undefined);
  assert.equal((await readDrink())?.milkMl, undefined);
  assert.equal((await readDrink())?.fullCost, 6500);
  assert.equal((await readDrink())?.ingredientItems[0].unitCost, 30);
  assert.equal((await readDrink())?.hasCostWarning, false);
  const auto = await updateResource('ingredients', String(base._id), { ...formula, yieldQuantity: null });
  assert.equal(auto.yieldEstimated, true);
  assert.equal(auto.yieldQuantity, 1000);
  assert.equal((await readMatcha())?.fullCost, 10200);
  assert.equal((await readMatcha())?.sellingPrice, matcha.sellingPrice);
  assert.equal((await readDrink())?.sellingPrice, drink.sellingPrice);
  await updateResource('ingredients', String(powder._id), { ...powderInput, referencePackagePrice: 350000 });
  assert.equal((await readMatcha())?.fullCost, 9900);
  const powderPurchase = await createResource('purchases', {
    ...purchase, ingredientId: String(powder._id), totalAmount: 300000,
  });
  assert.equal((await readMatcha())?.fullCost, 8900);
  await deleteResource('purchases', String(powderPurchase._id));
  assert.equal((await readMatcha())?.fullCost, 9900);
  assert.equal((await readDrink())?.fullCost, 5300);
  await updateResource('purchases', String(bought._id), { ...purchase, totalAmount: 20000 });
  assert.equal((await readDrink())?.fullCost, 4900);
  const measured = await updateResource('ingredients', String(base._id), formula);
  assert.equal(measured.yieldEstimated, false);
  assert.equal((await readDrink())?.fullCost, 6000);
  await updateResource('ingredients', String(base._id), { ...formula, yieldQuantity: 1, costUnit: 'lít' });
  assert.equal((await readDrink())?.fullCost, 4900);
  assert.equal((await readDrink())?.revision, drink.revision);
  await assert.rejects(updateResource('ingredients', String(base._id), { ...formula, costUnit: 'g' }), { status: 409 });
  await assert.rejects(deleteResource('ingredients', String(sugar._id)), { status: 409 });
  await assert.rejects(deleteResource('ingredients', String(base._id)), { status: 409 });
  await deleteResource('purchases', String(bought._id));
  assert.equal((await readDrink())?.hasCostWarning, true);
  assert.equal((await readDrink())?.fullCost, 4500);
  await recalculateProductCosts();
  assert.equal((await readDrink())?.fullCost, 4500);
  const estimate = await createOnboardedProduct({
    ...costForm, name: 'Flan thử', costEstimateNote: 'Chưa có giá Matcha',
  });
  assert.equal(estimate.hasCostWarning, true);
  await recalculateProductCosts({ _id: estimate._id });
  assert.equal((await products.findOne({ _id: estimate._id }))?.hasCostWarning, true);
  const checked = await updateOnboardedProduct(String(estimate._id), {
    ...costForm, name: estimate.name, expectedRevision: estimate.revision, costEstimateNote: '',
  });
  assert.equal(checked.hasCostWarning, false);
  await deleteResource('products', String(drink._id), drink.revision);
  await deleteResource('products', String(matcha._id), matcha.revision);
  await deleteResource('ingredients', String(flavored._id));
  await deleteResource('ingredients', String(base._id));
  console.log('PASS: batch recipe, price propagation, output conversion, warnings and reference checks');
  await deleteResource('products', String(recipeId), hidden.revision);
  assert.equal(await oldMenu.countDocuments({ _id: onlineId }), 0);
  console.log('PASS: merge, compatibility view, pricing, costs, publication, revisions, groups, deletion');
} finally {
  await mongo.disconnect();
  if (db.databaseName === dbName) await db.dropDatabase();
  await client.close();
}
