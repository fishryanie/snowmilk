'use client';

import {
  ArrowRightOutlined,
  BarChartOutlined,
  DownOutlined,
  SettingOutlined,
  ShopOutlined,
  ShoppingCartOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import Link from 'next/link';
import { useId, useState, type ComponentProps } from 'react';
import { useCurrentAccess } from '@/components/v2/access-context';
import { isNavigationRouteActive, type VisibleNavigationArea } from '@/lib/app-navigation';
import { prefetchRouteData } from '@/lib/route-data';
import styles from './app-navigation.module.css';

const areaIcons = {
  overview: BarChartOutlined,
  sales: ShopOutlined,
  purchases: ShoppingCartOutlined,
  finance: WalletOutlined,
  settings: SettingOutlined,
};

function NavigationLink({ href, v2Enabled, isCurrent, ...props }: Omit<ComponentProps<typeof Link>, 'href'> & {
  href: string;
  v2Enabled: boolean;
  isCurrent?: boolean;
}) {
  function prefetch() {
    if (!isCurrent) prefetchRouteData(href, v2Enabled);
  }

  return <Link href={href} onPointerEnter={prefetch} onFocus={prefetch} onTouchStart={prefetch} onNavigate={prefetch} {...props} />;
}

export function PrimaryNavigation({ areas, activeArea, pathname, v2Enabled, compact }: {
  areas: VisibleNavigationArea[];
  activeArea?: VisibleNavigationArea['id'];
  pathname: string;
  v2Enabled: boolean;
  compact?: boolean;
}) {
  return (
    <nav
      aria-label='Điều hướng chính'
      className={`${styles.sidebarNav}${compact ? ` ${styles.compact}` : ''}`}
    >
      {areas.map((area) => {
        const Icon = areaIcons[area.id];
        const destination = area.links[0].href;
        const isCurrent = pathname === destination || (pathname === '/' && area.id === 'overview');
        return (
          <NavigationLink
            key={area.id}
            href={destination}
            v2Enabled={v2Enabled}
            isCurrent={isCurrent}
            aria-current={isCurrent ? 'page' : area.id === activeArea ? 'location' : undefined}
            className={styles.sidebarLink}
            title={compact ? area.label : undefined}
            aria-label={compact ? area.label : undefined}
          >
            <span className={styles.sidebarIcon} aria-hidden='true'><Icon /></span>
            <span className={styles.primaryLabel}>{area.label}</span>
          </NavigationLink>
        );
      })}
    </nav>
  );
}

export function SectionNavigation({ area, pathname, v2Enabled }: {
  area: VisibleNavigationArea;
  pathname: string;
  v2Enabled: boolean;
}) {
  const moreId = useId();
  const activeInMore = area.more.some(({ href }) => isNavigationRouteActive(pathname, href));
  const [moreOpen, setMoreOpen] = useState(activeInMore);
  if (area.links.length === 1 && area.more.length === 0) return null;

  const sectionLink = ({ href, label }: VisibleNavigationArea['more'][number]) => {
    const active = isNavigationRouteActive(pathname, href);
    return (
      <NavigationLink key={href} href={href} v2Enabled={v2Enabled} isCurrent={active}
        aria-current={pathname === href ? 'page' : active ? 'location' : undefined} className={styles.sectionLink}>
        {label}
      </NavigationLink>
    );
  };

  return (
    <nav className={`page-wrap ${styles.sectionNav}`} aria-label={`Trong mục ${area.label}`}>
      <div className={styles.sectionRow}>
        {area.links.map(sectionLink)}
        {area.more.length > 0 ? (
          <button type='button' className={`${styles.sectionLink} ${styles.moreButton}`}
            aria-expanded={moreOpen} aria-controls={moreId} onClick={() => setMoreOpen((open) => !open)}>
            {area.moreLabel}
            <DownOutlined aria-hidden='true' />
          </button>
        ) : null}
      </div>
      {area.more.length > 0 ? (
        <div id={moreId} className={styles.moreRow} hidden={!moreOpen}>
          {area.more.map(sectionLink)}
        </div>
      ) : null}
    </nav>
  );
}

const dailyActions = [
  { id: 'sales', href: '/sales', title: 'Chốt doanh thu', detail: 'Tiền mặt và chuyển khoản của tiệm sữa.', permission: 'sales:read' },
  { id: 'purchases', href: '/purchases', title: 'Nhập hàng', detail: 'Nguyên liệu và vật tư đã mua.', permission: 'purchases:read' },
  { id: 'finance', href: '/expenses', title: 'Chi phí', detail: 'Ghi khoản chi theo nhóm.', permission: 'finance:write' },
] as const;

export function DashboardShortcuts({ v2Enabled }: { v2Enabled: boolean }) {
  const { can, loading } = useCurrentAccess();
  const actions = dailyActions.filter(({ permission }) => loading || can(permission));
  if (!actions.length) return null;

  return (
    <section className={`page-wrap ${styles.shortcuts}`} aria-labelledby='daily-actions-heading'>
      <h2 id='daily-actions-heading'>Việc thường làm</h2>
      <div className={styles.shortcutGrid}>
        {actions.map(({ id, href, title, detail }) => {
          const Icon = areaIcons[id];
          return (
            <NavigationLink key={id} href={href} v2Enabled={v2Enabled} className={styles.shortcut}>
              <span className={styles.shortcutIcon} aria-hidden='true'><Icon /></span>
              <span className={styles.shortcutText}><strong>{title}</strong><span>{detail}</span></span>
              <ArrowRightOutlined aria-hidden='true' className={styles.shortcutArrow} />
            </NavigationLink>
          );
        })}
      </div>
    </section>
  );
}
