'use client';

import { PageHeader } from '@/components/common/page-header';
import { Alert, Button, Skeleton } from 'antd';
import { CommentOutlined, RobotOutlined } from '@ant-design/icons';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Fragment, type ReactNode } from 'react';
import { CurrentAccessProvider, useCurrentAccess } from '@/components/v2/access-context';

function Content({ children }: { children: ReactNode }) {
  const { access, loading, error } = useCurrentAccess();
  const pathname = usePathname();
  return <div className='page-wrap zalo-workspace'>
    <PageHeader title='Zalo Bot' description='Theo dõi hội thoại và quản lý trả lời tự động.'
      actions={<span className='zalo-channel'><span /> Bot Cái Tiệm Sữa</span>} />
    <nav className='zalo-tabs' aria-label='Quản lý Zalo Bot'>
      <Link href='/zalo' className={pathname === '/zalo' ? 'is-active' : ''}><CommentOutlined /> Hội thoại</Link>
      <Link href='/zalo/settings' className={pathname === '/zalo/settings' ? 'is-active' : ''}><RobotOutlined /> Trả lời tự động</Link>
    </nav>
    {loading ? <Skeleton active /> : !access || error ? <Alert showIcon type='warning' title='Đăng nhập để xem tin nhắn khách hàng' description={error || 'Dùng tài khoản quản trị hoặc nhân viên của tiệm.'} action={<Link href={`/sign-in?next=${encodeURIComponent(pathname)}`}><Button type='primary'>Đăng nhập</Button></Link>} /> : <Fragment key={`${access.userId}:${access.organizationId}`}>{children}</Fragment>}
  </div>;
}
export function ZaloShell({ children }: { children: ReactNode }) {
  return <CurrentAccessProvider><Content>{children}</Content></CurrentAccessProvider>;
}
