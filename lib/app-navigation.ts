export type NavigationRoute = {
  href: string;
  label: string;
  title?: string;
};

export type NavigationArea = {
  id: 'overview' | 'income' | 'sales' | 'zalo' | 'package' | 'purchases' | 'finance' | 'settings';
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
    ],
    more: [],
  },
  {
    id: 'sales',
    label: 'Đơn online',
    links: [{ href: '/storefront/orders', label: 'Đơn online', title: 'Đơn hàng online' }],
    more: [],
  },
  {
    id: 'zalo',
    label: 'Zalo Bot',
    links: [{ href: '/zalo', label: 'Zalo Bot' }],
    more: [],
  },
  {
    id: 'package',
    label: 'Sản phẩm',
    links: [{ href: '/products', label: 'Sản phẩm' }],
    more: [],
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
