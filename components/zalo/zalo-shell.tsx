'use client';

import { PageHeader } from '@/components/common/page-header';
import { CommentOutlined, RobotOutlined } from '@ant-design/icons';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode } from 'react';

export function ZaloShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return <div className='page-wrap zalo-workspace'>
    <PageHeader title='Zalo Bot' description='Theo dõi hội thoại và quản lý trả lời tự động.'
      actions={<span className='zalo-channel'><span /> Bot Cái Tiệm Sữa</span>} />
    <nav className='zalo-tabs' aria-label='Quản lý Zalo Bot'>
      <Link href='/zalo' className={pathname === '/zalo' ? 'is-active' : ''}><CommentOutlined /> Hội thoại</Link>
      <Link href='/zalo/settings' className={pathname === '/zalo/settings' ? 'is-active' : ''}><RobotOutlined /> Trả lời tự động</Link>
    </nav>
    {children}
  </div>;
}
