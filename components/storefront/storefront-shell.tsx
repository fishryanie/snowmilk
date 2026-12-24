'use client';

import { Space, Tabs } from 'antd';
import { usePathname, useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { prefetchRouteData } from '@/lib/route-data';

const tabs = [
  { key: '/storefront/orders', label: 'Đơn hàng' },
  { key: '/storefront/products', label: 'Món trên app' },
  { key: '/storefront/settings', label: 'Shop & QR' },
];

export function StorefrontShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  return (
    <div className='page-wrap storefront-workspace'>
      <Tabs activeKey={pathname} items={tabs} onChange={path => {
        prefetchRouteData(path);
        router.push(path);
      }} />
      <Space orientation='vertical' size={20} style={{ width: '100%' }}>
        {children}
      </Space>
    </div>
  );
}
