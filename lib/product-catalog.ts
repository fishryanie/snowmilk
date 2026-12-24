import { getMaxToppings, type ShopProduct } from './storefront-core/types';

export type OnlineFields = Omit<ShopProduct, 'id' | 'name' | 'price' | 'revision' | 'toppingSelection'>;

export function onlineFields(product?: Partial<ShopProduct>): OnlineFields {
  return {
    category: product?.category ?? '',
    description: product?.description ?? '',
    imageUrl: product?.imageUrl ?? '',
    imagePosition: product?.imagePosition ?? 'center',
    badge: product?.badge ?? '',
    unit: product?.unit ?? 'phần',
    status: product?.status ?? 'hidden',
    toppings: product?.toppings ?? [],
    maxToppings: getMaxToppings(product ?? {}),
    sortOrder: product?.sortOrder ?? 0,
  };
}

export function onlineStatus(product: { isActive?: boolean; status?: ShopProduct['status'] }) {
  return product.isActive === false ? 'hidden' : (product.status ?? 'hidden');
}

export function catalogStoreId() {
  return process.env.STOREFRONT_STORE_ID || 'milk-shop';
}

export function productScope() {
  return { storeId: { $in: [null, catalogStoreId()] } };
}

export function revisionFilter(revision = 0) {
  return revision === 0 ? { revision: { $in: [null, 0] } } : { revision };
}
