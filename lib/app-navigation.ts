export type NavigationRoute = {
  href: string;
  label: string;
  title?: string;
};

export type NavigationArea = {
  id: 'overview' | 'income' | 'purchases' | 'finance' | 'settings';
  label: string;
  links: [NavigationRoute, ...NavigationRoute[]];
  moreLabel?: string;
  more: NavigationRoute[];
};

export const navigationAreas: NavigationArea[] = [
  {
    id: 'overview',
    label: 'Tổng quan',
    links: [
      { href: '/dashboard', label: 'Tổng quan' },
    ],
    more: [],
  },
  {
    id: 'income',
    label: 'Thu nhập',
    links: [
      { href: '/income', label: 'Thu nhập' },
      { href: '/storefront/orders', label: 'Đơn online', title: 'Đơn hàng online' },
      { href: '/products', label: 'Món & giá' },
    ],
    moreLabel: 'Kênh bán',
    more: [
      { href: '/storefront/products', label: 'Món trên app' },
      { href: '/zalo', label: 'Zalo Bot' },
    ],
  },
  {
    id: 'purchases',
    label: 'Nhập hàng',
    links: [
      { href: '/purchases', label: 'Nhập hàng' },
      { href: '/ingredients', label: 'Hàng hóa', title: 'Danh mục hàng hóa' },
    ],
    more: [],
  },
  {
    id: 'finance',
    label: 'Chi phí',
    links: [
      { href: '/expenses', label: 'Chi phí' },
    ],
    more: [],
  },
  {
    id: 'settings',
    label: 'Cài đặt',
    links: [
      { href: '/storefront/settings', label: 'Shop & QR', title: 'Shop & QR chuyển khoản' },
    ],
    more: [],
  },
];

export function isNavigationRouteActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function resolveNavigation(pathname: string) {
  const path = pathname === '/' ? '/dashboard' : pathname;
  for (const area of navigationAreas) {
    const route = [...area.links, ...area.more].find(({ href }) => isNavigationRouteActive(path, href));
    if (route) return { areaId: area.id, route };
  }
  return undefined;
}
