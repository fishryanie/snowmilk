import type { Permission } from '@/lib/auth/permissions';

export type NavigationRoute = {
  href: string;
  label: string;
  title?: string;
  permission: Permission;
  v2Only?: boolean;
};

type NavigationArea = {
  id: 'overview' | 'sales' | 'purchases' | 'finance' | 'settings';
  label: string;
  links: NavigationRoute[];
  moreLabel?: string;
  more?: NavigationRoute[];
};

const areas: NavigationArea[] = [
  {
    id: 'overview',
    label: 'Tổng quan',
    links: [
      { href: '/dashboard', label: 'Tổng quan', permission: 'reports:read' },
      { href: '/reports', label: 'Báo cáo doanh thu', permission: 'reports:read', v2Only: true },
    ],
  },
  {
    id: 'sales',
    label: 'Bán hàng',
    links: [
      { href: '/sales', label: 'Chốt doanh thu', title: 'Chốt bán hàng cuối ngày', permission: 'sales:read' },
      { href: '/storefront/orders', label: 'Đơn online', title: 'Đơn hàng online', permission: 'sales:read' },
      { href: '/products', label: 'Món & giá', permission: 'catalog:read' },
    ],
    moreLabel: 'Kênh bán',
    more: [
      { href: '/storefront/products', label: 'Món trên app', permission: 'catalog:read' },
      { href: '/zalo', label: 'Zalo Bot', permission: 'sales:read' },
    ],
  },
  {
    id: 'purchases',
    label: 'Nhập hàng',
    links: [
      { href: '/purchases', label: 'Nhập hàng', permission: 'purchases:read' },
      { href: '/ingredients', label: 'Hàng hóa', title: 'Danh mục hàng hóa', permission: 'catalog:read' },
      { href: '/batches', label: 'Mẻ chuẩn bị', title: 'Nền sữa & topping đã nấu', permission: 'catalog:write' },
      { href: '/costing', label: 'Giá vốn', title: 'Giá vốn sản phẩm', permission: 'catalog:write' },
    ],
  },
  {
    id: 'finance',
    label: 'Thu chi',
    links: [
      { href: '/expenses', label: 'Chi phí', permission: 'finance:write' },
      { href: '/finance', label: 'Nguồn thu chi', permission: 'finance:write' },
      { href: '/equipment', label: 'Cơ sở vật chất', permission: 'finance:write' },
    ],
  },
  {
    id: 'settings',
    label: 'Cài đặt',
    links: [
      { href: '/settings', label: 'Cài đặt chung', title: 'Cài đặt hệ thống', permission: 'settings:manage' },
      { href: '/storefront/settings', label: 'Shop & QR', title: 'Shop & QR chuyển khoản', permission: 'catalog:read' },
      { href: '/employees', label: 'Nhân viên & quyền', title: 'Nhân viên & phân quyền', permission: 'team:manage', v2Only: true },
    ],
  },
];

export type VisibleNavigationArea = Omit<NavigationArea, 'links' | 'more'> & {
  links: [NavigationRoute, ...NavigationRoute[]];
  more: NavigationRoute[];
};

export function visibleNavigationAreas(v2Enabled: boolean, can: (permission: Permission) => boolean): VisibleNavigationArea[] {
  const visible = (route: NavigationRoute) => (!route.v2Only || v2Enabled) && can(route.permission);
  return areas.flatMap((area) => {
    const [first, ...rest] = area.links.filter(visible);
    const more = area.more?.filter(visible) ?? [];
    if (first) return [{ ...area, links: [first, ...rest], more }];
    const [fallback, ...additional] = more;
    return fallback ? [{ ...area, links: [fallback, ...additional], more: [] }] : [];
  });
}

export function isNavigationRouteActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function resolveNavigation(pathname: string) {
  const path = pathname === '/' ? '/dashboard' : pathname;
  for (const area of areas) {
    const route = [...area.links, ...(area.more ?? [])].find(({ href }) => isNavigationRouteActive(path, href));
    if (route) return { areaId: area.id, route };
  }
  return undefined;
}
