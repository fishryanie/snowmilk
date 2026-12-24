'use client';

import { DownOutlined, EllipsisOutlined } from '@ant-design/icons';
import { OutlineIcon } from '@/components/common/outline-icon';
import Link from 'next/link';
import { useId, useState, type ComponentProps } from 'react';
import { isNavigationRouteActive, type NavigationArea } from '@/lib/app-navigation';
import { prefetchRouteData } from '@/lib/route-data';
import styles from './app-navigation.module.css';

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

const mobileTabs = new Set<NavigationArea['id']>(['overview', 'income', 'purchases', 'finance']);

export function PrimaryNavigation({ areas, activeArea, pathname, v2Enabled, compact }: {
  areas: NavigationArea[];
  activeArea?: NavigationArea['id'];
  pathname: string;
  v2Enabled: boolean;
  compact?: boolean;
}) {
  const moreId = useId();
  const moreAreas = areas.filter(({ id }) => !mobileTabs.has(id));

  function areaLink(area: NavigationArea, inMenu = false) {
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
        data-desktop-only={inMenu || mobileTabs.has(area.id) ? undefined : true}
        title={compact ? area.label : undefined}
        aria-label={compact ? area.label : undefined}
        onClick={inMenu ? (event) => event.currentTarget.parentElement?.hidePopover() : undefined}
      >
        <span className={styles.sidebarIcon} aria-hidden='true'><OutlineIcon name={area.id} /></span>
        <span className={styles.primaryLabel}>{area.label}</span>
      </NavigationLink>
    );
  }

  return (
    <nav
      aria-label='Điều hướng chính'
      className={`${styles.sidebarNav}${compact ? ` ${styles.compact}` : ''}`}
    >
      {areas.map((area) => areaLink(area))}
      {moreAreas.length > 0 ? (
        <>
          <button type='button' popoverTarget={moreId} className={`${styles.sidebarLink} ${styles.mobileMore}`}
            aria-current={moreAreas.some(({ id }) => id === activeArea) ? 'location' : undefined}>
            <EllipsisOutlined aria-hidden='true' />
            Thêm
          </button>
          <div key={pathname} id={moreId} popover='auto' className={styles.mobileMenu}>
            {moreAreas.map((area) => areaLink(area, true))}
          </div>
        </>
      ) : null}
    </nav>
  );
}

export function SectionNavigation({ area, pathname, v2Enabled }: {
  area: NavigationArea;
  pathname: string;
  v2Enabled: boolean;
}) {
  const moreId = useId();
  const activeInMore = area.more.some(({ href }) => isNavigationRouteActive(pathname, href));
  const [moreOpen, setMoreOpen] = useState(activeInMore);
  if (area.links.length === 1 && area.more.length === 0) return null;

  const sectionLink = ({ href, label }: NavigationArea['more'][number]) => {
    const active = isNavigationRouteActive(pathname, href);
    return (
      <NavigationLink key={href} href={href} v2Enabled={v2Enabled} isCurrent={active}
        aria-current={pathname === href ? 'page' : active ? 'location' : undefined} className={styles.sectionLink}>
        {label}
      </NavigationLink>
    );
  };

  return (
    <nav className={styles.sectionNav} aria-label={`Trong mục ${area.label}`}>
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
  { icon: 'purchases', href: '/purchases', title: 'Nhập hàng' },
  { icon: 'finance', href: '/expenses', title: 'Ghi chi phí' },
  { icon: 'plus', href: '/income', title: 'Thêm thu nhập' },
] as const;

export function DashboardShortcuts({ v2Enabled }: { v2Enabled: boolean }) {
  return (
    <nav className={styles.shortcuts} aria-label='Thao tác nhanh'>
      {dailyActions.map(({ icon, href, title }) => (
        <NavigationLink key={href} href={href} v2Enabled={v2Enabled} className={styles.shortcut} data-primary={icon === 'plus'}>
          <OutlineIcon name={icon} size={17} />
          {title}
        </NavigationLink>
      ))}
    </nav>
  );
}
